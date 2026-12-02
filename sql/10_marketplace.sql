-- 10_marketplace.sql — the bridge between workspaces.
-- A seller lists a property (item.listed_at); it then shows on every
-- buyer's and investor's map. Offers live in app_offer because they cross
-- workspaces (the buyer's and the seller's). When the seller accepts, a
-- Contract (party = the buyer as a Customer, fulfilment checklist = the
-- contingencies) is created in the seller's workspace — from there it is
-- ordinary Frappe data: Deal Management, Scheduled Closings, Pending, Closed.
alter table item add column if not exists listed_at timestamptz;
alter table item add column if not exists listing_note text;
create index if not exists item_listed_idx on item (listed_at) where listed_at is not null;

create table if not exists app_offer (
  id uuid primary key default gen_random_uuid(),
  listing_tenant uuid not null,
  item_name text not null,
  item_label text,
  buyer_tenant uuid not null,
  buyer_user uuid,
  buyer_email text not null,
  buyer_name text,
  amount_cents bigint not null check (amount_cents > 0),
  earnest_cents bigint,
  financing text not null default 'cash',
  down_payment_pct numeric,
  close_date date,
  inspection_days int,
  contingencies text[] not null default '{}',
  message text,
  status text not null default 'submitted' check (status in ('submitted','countered','accepted','declined','withdrawn','expired')),
  counter_cents bigint,
  counter_message text,
  counter_close_date date,
  expires_at timestamptz,
  contract_name text,
  parent_id uuid references app_offer(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_offer_listing_idx on app_offer (listing_tenant, item_name, created_at desc);
create index if not exists app_offer_buyer_idx on app_offer (buyer_tenant, created_at desc);

create table if not exists app_offer_event (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references app_offer(id) on delete cascade,
  actor text not null,
  action text not null,
  amount_cents bigint,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists app_offer_event_idx on app_offer_event (offer_id, created_at);

insert into app_docfield (doctype, fieldname, label, fieldtype, options, reqd, in_list_view, idx, depends_on, mandatory_depends_on, read_only_depends_on, fetch_from, fetch_if_empty, default_value, description, hidden, read_only, in_standard_filter, collapsible) values
  ('Item', 'listed_at', 'Listed On Market', 'Datetime', '', false, false, 9020, 'eval:doc.item_type=="property"', '', '', '', false, '', 'Set when the owner lists the property for sale on Submarket.', false, true, false, false),
  ('Item', 'listing_note', 'Listing Description', 'Small Text', '', false, false, 9021, 'eval:doc.item_type=="property"', '', '', '', false, '', '', false, false, false, false),
  ('Item', 'condition_assessment', 'Condition Assessment', 'Long Text', '', false, false, 9022, '', '', '', '', false, '', 'Room-by-room condition (JSON) from the seller portal.', true, false, false, false),
  ('Contract', 'deal_section', 'Property Sale', 'Section Break', '', false, false, 9200, '', '', '', '', false, '', '', false, false, false, false),
  ('Contract', 'property', 'Property', 'Link', 'Item', false, true, 9201, '', '', '', '', false, '', '', false, false, true, false),
  ('Contract', 'sale_price_cents', 'Sale Price', 'Currency', '', false, true, 9202, '', '', '', '', false, '', '', false, false, false, false),
  ('Contract', 'earnest_money_cents', 'Earnest Money', 'Currency', '', false, false, 9203, '', '', '', '', false, '', '', false, false, false, false),
  ('Contract', 'financing', 'Financing', 'Select', E'cash\nconventional\nfha\nva\nhard_money\nseller_financing', false, false, 9204, '', '', '', '', false, '', '', false, false, false, false),
  ('Contract', 'offer_id', 'Offer Reference', 'Data', '', false, false, 9205, '', '', '', '', false, '', '', true, true, false, false)
on conflict (tenant_id, doctype, fieldname) do nothing;
alter table item add column if not exists condition_assessment text;

-- Real columns for the Contract property-sale fields (queried by /api/deals).
alter table contract add column if not exists property text;
alter table contract add column if not exists sale_price_cents bigint;
alter table contract add column if not exists earnest_money_cents bigint;
alter table contract add column if not exists financing text;
alter table contract add column if not exists offer_id text;
create index if not exists contract_property_idx on contract (tenant_id, property);
update contract set property = coalesce(property, custom_fields->>'property'),
  sale_price_cents = coalesce(sale_price_cents, (custom_fields->>'sale_price_cents')::bigint),
  earnest_money_cents = coalesce(earnest_money_cents, (custom_fields->>'earnest_money_cents')::bigint),
  financing = coalesce(financing, custom_fields->>'financing'),
  offer_id = coalesce(offer_id, custom_fields->>'offer_id'),
  custom_fields = custom_fields - 'property' - 'sale_price_cents' - 'earnest_money_cents' - 'financing' - 'offer_id'
 where custom_fields ?| array['property','sale_price_cents','earnest_money_cents','financing','offer_id'];
