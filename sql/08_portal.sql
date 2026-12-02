-- 08_portal.sql — two portals, onboarding hand-off and KYC.
-- 1. persona on every membership: 'homeowner' (buyer/seller shell) or
--    'investor' (the ERP). Set from the marketing onboarding hand-off and
--    changeable later from Settings → Upgrade.
-- 2. onboarding: the answers the person gave during onboarding, kept as-is.
-- 3. app_kyc: identity / investor-status / seller-authority / entity
--    records, one row per section, with the derived Reg D and Reg CF results.
-- Idempotent.

alter table app_member add column if not exists persona text not null default 'investor';
alter table app_member add column if not exists onboarding jsonb not null default '{}'::jsonb;
alter table app_member add column if not exists onboarded_at timestamptz;
alter table app_workspace add column if not exists kind text not null default 'company';
alter table app_workspace add column if not exists owner_user uuid;

create table if not exists app_kyc (
  user_id uuid not null,
  tenant_id uuid not null references app_workspace(id) on delete cascade,
  section text not null check (section in ('identity','investor','seller','entity','aml')),
  data jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','submitted','needs_info','verified','rejected')),
  accredited boolean,
  accredited_basis text,
  reg_cf_limit_cents bigint,
  reviewer text,
  review_note text,
  submitted_at timestamptz,
  verified_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, tenant_id, section)
);
create index if not exists app_kyc_tenant_idx on app_kyc (tenant_id, status);

-- Audit trail for every KYC change (who, when, what changed).
create table if not exists app_kyc_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tenant_id uuid not null,
  section text not null,
  action text not null,
  actor text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_kyc_log_idx on app_kyc_log (tenant_id, user_id, created_at desc);

-- Dashboard layout per user (Customize drawer).
create table if not exists app_dashboard_pref (
  user_id uuid not null,
  tenant_id uuid not null,
  board text not null,
  widgets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, tenant_id, board)
);

-- Messages (the Messages rail item): simple threads between workspace
-- members and the records they discuss.
create table if not exists app_message_thread (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  subject text not null,
  ref_doctype text,
  ref_name text,
  created_by text,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create table if not exists app_message (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references app_message_thread(id) on delete cascade,
  tenant_id uuid not null,
  sender text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists app_message_thread_idx on app_message (thread_id, created_at);
