import { db, ensureInitialData } from '@/db/database';
import { hashAccessCode, mergeEntityLists } from '@/domain/syncEngine';
import type {
  BaseEntity,
  SyncStatus,
  SyncableTableName,
} from '@/types/models';

const SYNC_TABLES: SyncableTableName[] = [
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
];

interface SyncPayload {
  vault_hash: string;
  since: string | null;
  changes: Partial<Record<SyncableTableName, BaseEntity[]>>;
}

interface SyncResponse {
  server_time: string;
  changes: Partial<Record<SyncableTableName, BaseEntity[]>>;
}

export interface SyncRunResult {
  status: SyncStatus;
  lastSyncAt: string | null;
  message: string | null;
}

export function isCloudSyncConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(url && key);
}

export async function deriveCurrentSyncStatus(): Promise<{
  status: SyncStatus;
  lastSyncAt: string | null;
}> {
  const meta = await ensureInitialData();
  if (!meta.sync_enabled || !meta.access_code_hash) {
    return { status: 'needs_code', lastSyncAt: meta.last_sync_at };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline', lastSyncAt: meta.last_sync_at };
  }
  if (meta.has_pending_changes) {
    return { status: 'pending', lastSyncAt: meta.last_sync_at };
  }
  return { status: 'synced', lastSyncAt: meta.last_sync_at };
}

export async function setupAccessCode(rawCode: string): Promise<void> {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    throw new Error('Kode akses tidak boleh kosong.');
  }
  const hash = await hashAccessCode(trimmed);
  await ensureInitialData();
  await db.localMeta.update('singleton', {
    access_code_hash: hash,
    sync_enabled: true,
    has_pending_changes: true,
    last_sync_at: null,
  });
}

export async function disconnectSync(): Promise<void> {
  await ensureInitialData();
  await db.localMeta.update('singleton', {
    access_code_hash: null,
    sync_enabled: false,
    has_pending_changes: false,
    last_sync_at: null,
  });
}

export async function syncNow(): Promise<SyncRunResult> {
  const meta = await ensureInitialData();
  if (!meta.sync_enabled || !meta.access_code_hash) {
    return {
      status: 'needs_code',
      lastSyncAt: meta.last_sync_at,
      message: 'Masukkan atau buat kode akses terlebih dahulu.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      lastSyncAt: meta.last_sync_at,
      message: 'Perangkat sedang offline. Perubahan lokal tetap tersimpan dan akan disinkronkan saat online.',
    };
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return {
      status: 'pending',
      lastSyncAt: meta.last_sync_at,
      message:
        'Endpoint cloud sync belum dikonfigurasi di aplikasi ini. Data tetap tersimpan lokal dan bisa diekspor ke JSON.',
    };
  }

  try {
    const since = meta.last_sync_at;
    const changes: Partial<Record<SyncableTableName, BaseEntity[]>> = {};

    for (const tableName of SYNC_TABLES) {
      const table = db.table(tableName);
      const rows = since
        ? await table.where('updated_at').above(since).toArray()
        : await table.toArray();
      if (rows.length > 0) {
        changes[tableName] = rows as BaseEntity[];
      }
    }

    const payload: SyncPayload = {
      vault_hash: meta.access_code_hash,
      since,
      changes,
    };

    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/sync`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 429) {
      return {
        status: 'error',
        lastSyncAt: meta.last_sync_at,
        message: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        lastSyncAt: meta.last_sync_at,
        message: 'Sinkronisasi belum berhasil diselesaikan. Coba lagi beberapa saat lagi.',
      };
    }

    const body = (await res.json()) as SyncResponse;

    await db.transaction(
      'rw',
      [
        db.categories,
        db.tasks,
        db.dayTemplates,
        db.templateVersions,
        db.templateSlots,
        db.schedulePlans,
        db.dayOverrides,
        db.slotLogs,
        db.settings,
        db.airdrops,
        db.localMeta,
      ],
      async () => {
        for (const tableName of SYNC_TABLES) {
          const remoteRows = body.changes?.[tableName];
          if (!remoteRows || remoteRows.length === 0) continue;
          const table = db.table(tableName);
          const localRows = (await table.toArray()) as BaseEntity[];
          const merged = mergeEntityLists(localRows, remoteRows);
          await table.bulkPut(merged);
        }

        await db.localMeta.update('singleton', {
          last_sync_at: body.server_time || new Date().toISOString(),
          has_pending_changes: false,
        });
      }
    );

    const updatedMeta = await db.localMeta.get('singleton');
    return {
      status: 'synced',
      lastSyncAt: updatedMeta?.last_sync_at ?? new Date().toISOString(),
      message: null,
    };
  } catch {
    return {
      status: 'error',
      lastSyncAt: meta.last_sync_at,
      message: 'Tidak dapat terhubung ke layanan sync saat ini. Data lokal tetap aman.',
    };
  }
}
