-- 04_local_auth_shim.sql — LOCAL PREVIEW ONLY. Never deploy to Supabase.
-- The unified schema's RLS policies read auth.jwt() ->> 'tenant_id'
-- (Supabase provides auth.jwt natively). Local Postgres has no auth schema,
-- so this shim defines auth.jwt() from the session setting the API sets on
-- every checkout (select set_config('app.tenant_id', ...)).
-- Unset setting -> tenant_id NULL -> policies fail closed (no rows visible).
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select jsonb_build_object('tenant_id', nullif(current_setting('app.tenant_id', true), ''));
$$;
