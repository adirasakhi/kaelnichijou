// Supabase Edge Function: KaelNichijou LWW Sync
// Deploy with: supabase functions deploy sync

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_TABLES = new Set([
  'categories',
  'tasks',
  'dayTemplates',
  'templateVersions',
  'templateSlots',
  'schedulePlans',
  'dayOverrides',
  'slotLogs',
  'settings',
  'airdrops',
]);

interface BaseRecord {
  id: string;
  updated_at: string;
  deleted_at?: string | null;
  device_id?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const rawVaultHash = typeof body.vault_hash === 'string' ? body.vault_hash : '';
    const vaultHash = rawVaultHash.trim().toLowerCase();
    const since = typeof body.since === 'string' ? body.since : null;
    const changes = (body.changes && typeof body.changes === 'object') ? body.changes : {};

    if (!/^[a-f0-9]{64}$/.test(vaultHash)) {
      return new Response(JSON.stringify({ error: 'Invalid vault hash' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Simple per-vault/IP sliding window rate limit (max 60 reqs / 5 minutes)
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rateKey = `${clientIp}:${vaultHash.slice(0, 12)}`;
    const now = new Date();
    const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000);

    const { data: rl } = await supabase
      .from('sync_rate_limits')
      .select('window_start, attempt_count')
      .eq('client_key', rateKey)
      .maybeSingle();

    if (rl && new Date(rl.window_start) > fiveMinAgo) {
      if (rl.attempt_count >= 60) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      await supabase
        .from('sync_rate_limits')
        .update({ attempt_count: rl.attempt_count + 1 })
        .eq('client_key', rateKey);
    } else {
      await supabase.from('sync_rate_limits').upsert({
        client_key: rateKey,
        window_start: now.toISOString(),
        attempt_count: 1,
      });
    }

    // 1. Apply incoming changes with Last-Write-Wins
    for (const [tableName, rows] of Object.entries(changes)) {
      if (!ALLOWED_TABLES.has(tableName) || !Array.isArray(rows)) continue;
      for (const row of rows as BaseRecord[]) {
        if (!row?.id || !row?.updated_at) continue;

        const { data: existing } = await supabase
          .from('sync_records')
          .select('updated_at, payload')
          .eq('vault_hash', vaultHash)
          .eq('table_name', tableName)
          .eq('record_id', row.id)
          .maybeSingle();

        if (!existing || new Date(row.updated_at).toISOString() >= new Date(existing.updated_at).toISOString()) {
          const { error: upsertError } = await supabase.from('sync_records').upsert({
            vault_hash: vaultHash,
            table_name: tableName,
            record_id: row.id,
            updated_at: row.updated_at,
            deleted_at: row.deleted_at ?? null,
            payload: row,
          });
          if (upsertError) throw upsertError;
        }
      }
    }

    // 2. Return server records updated since `since`
    let query = supabase
      .from('sync_records')
      .select('table_name, payload')
      .eq('vault_hash', vaultHash);

    if (since) {
      query = query.gt('updated_at', since);
    }

    const { data: deltaRows, error: queryError } = await query;
    if (queryError) throw queryError;

    const responseChanges: Record<string, BaseRecord[]> = {};
    for (const r of deltaRows ?? []) {
      if (!responseChanges[r.table_name]) {
        responseChanges[r.table_name] = [];
      }
      responseChanges[r.table_name].push(r.payload as BaseRecord);
    }

    return new Response(
      JSON.stringify({
        server_time: now.toISOString(),
        changes: responseChanges,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
