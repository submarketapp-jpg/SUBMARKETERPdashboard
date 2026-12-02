// POST /api/listing { item, listed, price_cents?, note? } — list or unlist a
// property on the Submarket market (visible on every buyer/investor map).
import { handler, readJson, parseQuery } from "@/lib/route";

export const POST = handler(async (c, t, req) => {
  const b = await readJson(req);
  const item = String(b.item ?? "");
  const { rows } = await c.query(`select name, latitude, list_price_cents from item where tenant_id=$1 and name=$2 and item_type='property'`, [t, item]);
  if (!rows[0]) throw new Error("Property not found");
  if (b.listed) {
    const price = b.price_cents ? Math.round(Number(b.price_cents)) : rows[0].list_price_cents;
    if (!price) throw new Error("Set an asking price before listing");
    if (rows[0].latitude === null) throw new Error("We could not place this address on the map yet. Check the address and try again.");
    await c.query(`update item set listed_at=coalesce(listed_at, now()), list_price_cents=$3, listing_note=coalesce($4, listing_note), property_status='active', modified=now() where tenant_id=$1 and name=$2`, [t, item, price, b.note ?? null]);
  } else {
    await c.query(`update item set listed_at=null, property_status='off_market', modified=now() where tenant_id=$1 and name=$2`, [t, item]);
  }
  return { ok: true, listed: Boolean(b.listed) };
});

// GET /api/listing?tenant=&item= — a property's public listing (any
// workspace, if listed) or full record (own workspace), its photos and
// videos, and the caller's offers on it.
export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const tenant = q.get("tenant") || t;
  const item = q.get("item") ?? "";
  const mine = tenant === t;
  const { rows } = await c.query(
    `select name, item_name, address, city, state, zip, county, property_type, property_status, beds, baths, sqft, lot_sqft, year_built, list_price_cents,
            estimated_value_cents, arv_cents, listed_at, listing_note, latitude lat, longitude lon, parcel_apn, mls_number, distress_flags, last_sale_date, last_sale_price_cents
            ${mine ? ", owner_name, owner_mailing_address, mortgage_balance_cents, repair_estimate_cents, mao_cents, condition_assessment" : ""}
       from item where tenant_id=$1 and name=$2 and item_type='property' ${mine ? "" : "and listed_at is not null"}`,
    [tenant, item]
  );
  if (!rows[0]) throw new Error("Property not found");
  const { rows: files } = await c.query(
    `select id, file_name, content_type, created_at from app_file where tenant_id=$1 and doctype='Item' and docname=$2 ${mine ? "" : "and (content_type like 'image/%' or content_type like 'video/%')"} order by created_at`,
    [tenant, item]
  );
  const { rows: offers } = await c.query(
    `select id, amount_cents, status, counter_cents, created_at, updated_at from app_offer where listing_tenant=$1 and item_name=$2 and ${mine ? "listing_tenant=$3" : "buyer_tenant=$3"} order by created_at desc`,
    [tenant, item, t]
  );
  return { property: { ...rows[0], listing_tenant: tenant, mine }, files: files.map((f) => ({ ...f, url: `/api/files/${f.id}/${encodeURIComponent(f.file_name)}` })), offers };
});
