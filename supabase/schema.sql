-- KaelNichijou Optional Cloud Sync Schema (Supabase Postgres)
-- Access is intentionally restricted to the Edge Function using the service role key.

create table if not exists public.sync_records (
  vault_hash text not null,
  table_name text not null,
  record_id text not null,
  updated_at timestamptz not null,
  deleted_at timestamptz null,
  payload jsonb not null,
  primary key (vault_hash, table_name, record_id)
);

create index if not exists idx_sync_records_vault_updated
  on public.sync_records (vault_hash, updated_at);

create table if not exists public.sync_rate_limits (
  client_key text primary key,
  window_start timestamptz not null default now(),
  attempt_count integer not null default 1
);

-- Enable RLS with zero public policies so anon clients cannot read or write tables directly.
alter table public.sync_records enable row level security;
alter table public.sync_rate_limits enable row level security;
