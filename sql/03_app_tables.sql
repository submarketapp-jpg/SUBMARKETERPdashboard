-- 03_app_tables.sql — the Operations Workspace's own tables.
-- These are APP tables, not Frappe DocTypes: they belong to the workspace
-- shell (workspaces, jobs, saved searches, alert prefs, audit history).
-- They are additive and never touch the unified schema (unified-schema.sql
-- + 02_rls_and_rei_seed.sql). Run once, after 02.
create table if not exists app_workspace (
  id uuid primary key,
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists app_job (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  kind text not null,            -- closing_review, ledger_post, import, ...
  status text not null default 'queued' check (status in ('queued','running','done','failed','acknowledged')),
  payload jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  run_at timestamptz,
  acknowledged_at timestamptz
);
create index if not exists app_job_tenant_idx on app_job(tenant_id, status, created_at desc);
create table if not exists app_saved_search (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  owner text not null default 'system',
  name text not null,
  doctype text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, owner, name)
);
-- Alert preferences: one row per (tenant, key); the value is JSON so a
-- preference can be a boolean, a list, or an object. The profile API reads
-- key/value pairs and upserts on (tenant_id, key).
create table if not exists app_alert_pref (
  tenant_id uuid not null,
  key text not null,
  value jsonb not null default 'true'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, key)
);
create table if not exists app_audit (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  doctype text not null,
  name text not null,
  action text not null,          -- create, update, submit, cancel, delete, convert, approve, reject
  actor text not null default 'system',
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_audit_tenant_idx on app_audit(tenant_id, doctype, name, created_at desc);

-- Workspaces. Submarket carries its real tenant id from the Unleashe system
-- (provisioned 2026-11-28) so tenant_id values line up when this deploys
-- against Supabase. Other workspaces are created by the admin, never seeded
-- as demo data.
insert into app_workspace (id, slug, name) values
  ('94dcac61-ceea-487a-996b-b66941135e83', 'submarket', 'Submarket')
  on conflict (id) do nothing;

-- Reference (master) data — configuration, not business records: the
-- lookup lists the app's own workflows depend on. Frappe ships these as
-- fixtures with the app; without them the status/mode lookups are empty.
-- No business records (properties, deals, invoices) are ever seeded.
insert into crm_lead_status (name, tenant_id, docstatus, owner, idx, custom_fields, lead_status) values
  ('New', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'New'),
  ('Contacted', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Contacted'),
  ('Qualified', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Qualified'),
  ('Lost', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Lost'),
  ('Converted', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Converted')
  on conflict (name) do nothing;
insert into mode_of_payment (name, tenant_id, docstatus, owner, idx, custom_fields, mode_of_payment) values
  ('Cash', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Cash'),
  ('Bank Transfer', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Bank Transfer'),
  ('Credit Card', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Credit Card'),
  ('Check', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Check')
  on conflict (name) do nothing;
insert into crm_deal_status (name, tenant_id, docstatus, owner, idx, custom_fields, deal_status) values
  ('New', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'New'),
  ('Contacted', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Contacted'),
  ('Qualified', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Qualified'),
  ('Proposal', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Proposal'),
  ('Negotiation', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Negotiation'),
  ('Won', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Won'),
  ('Lost', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Lost')
  on conflict (name) do nothing;
insert into item_group (name, tenant_id, docstatus, owner, idx, custom_fields, item_group_name, is_group) values
  ('All Item Groups', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'All Item Groups', true),
  ('Products', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Products', false),
  ('Services', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Services', false),
  ('Raw Material', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Raw Material', false),
  ('Consumable', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Consumable', false),
  ('Properties', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Properties', false)
  on conflict (name) do nothing;
insert into uom (name, tenant_id, docstatus, owner, idx, custom_fields, uom_name) values
  ('Nos', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Nos'),
  ('Unit', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Unit'),
  ('Sq Ft', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Sq Ft'),
  ('Acre', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Acre'),
  ('Lot', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Lot')
  on conflict (name) do nothing;
insert into currency (name, tenant_id, docstatus, owner, idx, custom_fields, currency_name) values
  ('USD', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'USD'),
  ('EUR', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'EUR'),
  ('GBP', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'GBP'),
  ('CAD', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'CAD')
  on conflict (name) do nothing;
insert into price_list (name, tenant_id, docstatus, owner, idx, custom_fields, price_list_name, currency, selling, buying) values
  ('Standard Selling', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Standard Selling', 'USD', true, false),
  ('Standard Buying', '94dcac61-ceea-487a-996b-b66941135e83', 0, 'system', 0, '{}'::jsonb, 'Standard Buying', 'USD', false, true)
  on conflict (name) do nothing;
