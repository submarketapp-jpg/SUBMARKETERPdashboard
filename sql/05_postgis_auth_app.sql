-- 05_postgis_auth_app.sql — production additions (run after 03).
-- 1. PostGIS: every property (Item with item_type='property') carries a
--    geography point kept in sync from latitude/longitude by trigger, with a
--    GIST index. The map (MapLibre) queries it by bounding box and radius.
-- 2. Membership: Supabase auth users -> workspace (tenant) with a role.
-- 3. Favorites, notifications and comments for the top rail.
-- Idempotent: safe to re-run.

create extension if not exists postgis;
create extension if not exists pgcrypto;

-- ---------- 1. PostGIS on properties ----------
alter table item add column if not exists latitude double precision;
alter table item add column if not exists longitude double precision;
alter table item add column if not exists geom geography(Point, 4326);
alter table item add column if not exists owner_name text;
alter table item add column if not exists owner_mailing_address text;
alter table item add column if not exists estimated_value_cents bigint;
alter table item add column if not exists mortgage_balance_cents bigint;
alter table item add column if not exists distress_flags text[] not null default '{}';
alter table item add column if not exists last_sale_date date;
alter table item add column if not exists last_sale_price_cents bigint;
alter table item add column if not exists geocode_source text;
create index if not exists item_geom_gix on item using gist (geom);
create index if not exists item_tenant_type_idx on item (tenant_id, item_type);

create or replace function item_sync_geom() returns trigger language plpgsql as $$
begin
  if new.latitude is not null and new.longitude is not null then
    new.geom := st_setsrid(st_makepoint(new.longitude, new.latitude), 4326)::geography;
  else
    new.geom := null;
  end if;
  return new;
end $$;
drop trigger if exists item_sync_geom_trg on item;
create trigger item_sync_geom_trg before insert or update of latitude, longitude on item
  for each row execute function item_sync_geom();

-- Field metadata so the generic form renders the new columns (Location tab).
insert into app_docfield (doctype, fieldname, label, fieldtype, options, reqd, in_list_view, idx, depends_on, mandatory_depends_on, read_only_depends_on, fetch_from, fetch_if_empty, default_value, description, hidden, read_only, in_standard_filter, collapsible) values
  ('Item', 'geo_section', 'Location & Owner', 'Section Break', '', false, false, 9000, 'eval:doc.item_type=="property"', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'latitude', 'Latitude', 'Float', '', false, false, 9001, '', '', '', '', false, '', 'Filled automatically from the address (Pelias geocoder).', false, false, false, false),
  ('Item', 'longitude', 'Longitude', 'Float', '', false, false, 9002, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'geocode_source', 'Geocode Source', 'Data', '', false, false, 9003, '', '', '', '', false, '', '', false, true, false, false),
  ('Item', 'geo_col', '', 'Column Break', '', false, false, 9004, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'owner_name', 'Owner Name', 'Data', '', false, false, 9005, '', '', '', '', false, '', '', false, false, true, false),
  ('Item', 'owner_mailing_address', 'Owner Mailing Address', 'Small Text', '', false, false, 9006, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'estimated_value_cents', 'Estimated Value', 'Currency', '', false, false, 9007, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'mortgage_balance_cents', 'Mortgage Balance', 'Currency', '', false, false, 9008, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'last_sale_date', 'Last Sale Date', 'Date', '', false, false, 9009, '', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'last_sale_price_cents', 'Last Sale Price', 'Currency', '', false, false, 9010, '', '', '', '', false, '', '', false, false, false, false)
on conflict (tenant_id, doctype, fieldname) do nothing;

-- Bounding-box search used by /api/geo/properties.
create or replace function app_properties_in_bbox(
  p_tenant uuid, p_west double precision, p_south double precision,
  p_east double precision, p_north double precision, p_limit int default 2000
) returns setof item language sql stable as $$
  select * from item
   where tenant_id = p_tenant and item_type = 'property' and geom is not null
     and geom && st_makeenvelope(p_west, p_south, p_east, p_north, 4326)::geography
   order by modified desc limit p_limit;
$$;

-- ---------- 2. Membership ----------
create table if not exists app_member (
  user_id uuid not null,
  tenant_id uuid not null references app_workspace(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'member' check (role in ('owner','admin','member','viewer')),
  created_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);
create index if not exists app_member_email_idx on app_member (lower(email));

create table if not exists app_invite (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app_workspace(id) on delete cascade,
  email text not null,
  role text not null default 'member',
  invited_by text,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);

-- ---------- 3. Favorites / notifications / comments ----------
create table if not exists app_favorite (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  owner text not null,
  label text not null,
  href text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, owner, href)
);

create table if not exists app_notification (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  owner text,               -- null = everyone in the workspace
  subject text not null,
  body text,
  doctype text,
  docname text,
  href text,
  kind text not null default 'info',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists app_notification_idx on app_notification (tenant_id, created_at desc);

create table if not exists app_comment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  doctype text not null,
  docname text not null,
  owner text not null,
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists app_comment_doc_idx on app_comment (tenant_id, doctype, docname, created_at desc);

-- Every submit/cancel becomes a workspace notification (Frappe's
-- Notification Log equivalent) so the bell in the top rail is live.
create or replace function app_audit_notify() returns trigger language plpgsql as $$
begin
  if new.action in ('submit','cancel','convert','approve','reject') then
    insert into app_notification (tenant_id, subject, doctype, docname, kind, href)
    values (new.tenant_id,
            initcap(new.action) || 'ed ' || new.doctype || ' ' || new.name,
            new.doctype, new.name,
            case when new.action in ('cancel','reject') then 'warning' else 'success' end,
            '/app/' || lower(replace(new.doctype, ' ', '-')) || '/' || new.name);
  end if;
  return new;
end $$;
drop trigger if exists app_audit_notify_trg on app_audit;
create trigger app_audit_notify_trg after insert on app_audit for each row execute function app_audit_notify();

-- RLS on the new tables (service connection bypasses; JWT callers isolated).
do $$
declare t text;
begin
  foreach t in array array['app_member','app_invite','app_favorite','app_notification','app_comment'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on %I', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = (auth.jwt() ->> ''tenant_id'')::uuid) with check (tenant_id = (auth.jwt() ->> ''tenant_id'')::uuid)', t);
  end loop;
end $$;
