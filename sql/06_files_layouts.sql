-- 06: attachments (stored in Postgres so they work on Vercel + Supabase with
-- no extra bucket config) and per-tenant dashboard widget layouts.
create table if not exists app_file (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  file_name text not null,
  content_type text not null default 'application/octet-stream',
  size_bytes int not null,
  data bytea not null,
  doctype text, docname text,
  owner text,
  created_at timestamptz not null default now()
);
create index if not exists app_file_doc on app_file (tenant_id, doctype, docname);
create table if not exists app_user_pref (
  tenant_id uuid not null,
  owner text not null,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, owner, key)
);
do $$ declare t text; begin
  foreach t in array array['app_file','app_user_pref'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on %I', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = (auth.jwt() ->> ''tenant_id'')::uuid) with check (tenant_id = (auth.jwt() ->> ''tenant_id'')::uuid)', t);
  end loop;
end $$;
