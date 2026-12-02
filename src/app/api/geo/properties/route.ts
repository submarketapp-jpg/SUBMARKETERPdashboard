// GET /api/geo/properties?bbox=w,s,e,n&status=&type=&distress=&q= — PostGIS.
// Returns GeoJSON for MapLibre. POST {name} geocodes an Item via Pelias and
// stores lat/lon (trigger keeps the geography column + GIST index in sync).
import { handler, parseQuery, readJson } from "@/lib/route";
import { search } from "@/lib/pelias";
export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const bbox = (q.get("bbox") ?? "-180,-85,180,85").split(",").map(Number);
  if (bbox.length !== 4 || bbox.some((x) => !Number.isFinite(x))) throw new Error("bbox must be w,s,e,n");
  // A geography envelope wider than a hemisphere wraps the wrong way round the
  // globe, so very wide views skip the spatial filter (the row limit still applies).
  // scope=market adds every listed property from other workspaces (the
  // marketplace) to the caller's own records. Owner details stay private.
  const market = q.get("scope") !== "mine";
  const wide = bbox[2] - bbox[0] >= 180 || bbox[3] - bbox[1] >= 90;
  const args: unknown[] = [t, ...bbox];
  const where: string[] = [];
  const add = (sql: string, v: unknown) => {
    args.push(v);
    where.push(sql.replace(/\?/g, `$${args.length}`));
  };
  if (q.get("status")) add("property_status = ?", q.get("status"));
  if (q.get("type")) add("property_type = any(?::text[])", q.get("type")!.split(","));
  if (q.get("distress")) add("? = any(coalesce(distress_flags, '{}'::text[]))", q.get("distress"));
  if (q.get("listed") === "1") where.push("listed_at is not null");
  if (q.get("min_price")) add("coalesce(list_price_cents, estimated_value_cents) >= ?", Number(q.get("min_price")));
  if (q.get("max_price")) add("coalesce(list_price_cents, estimated_value_cents) <= ?", Number(q.get("max_price")));
  if (q.get("beds")) add("beds >= ?", Number(q.get("beds")));
  if (q.get("baths")) add("baths >= ?", Number(q.get("baths")));
  if (q.get("min_sqft")) add("sqft >= ?", Number(q.get("min_sqft")));
  if (q.get("max_sqft")) add("sqft <= ?", Number(q.get("max_sqft")));
  if (q.get("min_lot")) add("lot_sqft >= ?", Number(q.get("min_lot")));
  if (q.get("max_lot")) add("lot_sqft <= ?", Number(q.get("max_lot")));
  if (q.get("q")) add("(item_name ilike ? or address ilike ? or city ilike ?)", `%${q.get("q")}%`);
  const sqlWhere = where.join(" and ");
  const { rows } = await c.query(
    `select name, item_name, address, city, state, zip, property_type, property_status, beds, baths, sqft, lot_sqft, year_built, list_price_cents, arv_cents,
            estimated_value_cents, ${market ? "case when tenant_id = $1 then mortgage_balance_cents end mortgage_balance_cents, case when tenant_id = $1 then owner_name end owner_name" : "mortgage_balance_cents, owner_name"},
            distress_flags, latitude lat, longitude lon, listed_at, listing_note, tenant_id::text listing_tenant, (tenant_id = $1) mine,
            (select f.id from app_file f where f.tenant_id = item.tenant_id and f.doctype = 'Item' and f.docname = item.name and f.content_type like 'image/%' order by f.created_at limit 1) photo
       from item
      where ${market ? "(tenant_id = $1 or listed_at is not null)" : "tenant_id = $1"} and item_type = 'property' and geom is not null
        and (${wide ? "($2::float8 + $3::float8 + $4::float8 + $5::float8) is not null" : "geom && st_makeenvelope($2,$3,$4,$5,4326)::geography"}) ${sqlWhere ? "and " + sqlWhere : ""}
      limit ${Math.min(Number(q.get("limit") ?? 2000) || 2000, 5000)}`,
    args as never[]
  );
  const [{ ungeocoded }] = (await c.query(`select count(*)::int ungeocoded from item where tenant_id=$1 and item_type='property' and geom is null`, [t])).rows;
  return {
    type: "FeatureCollection",
    ungeocoded,
    features: rows.map((r) => ({ type: "Feature", id: `${r.listing_tenant}:${r.name}`, geometry: { type: "Point", coordinates: [Number(r.lon), Number(r.lat)] }, properties: { ...r, lat: undefined, lon: undefined, photo: r.photo ? `/api/files/${r.photo}/photo` : null } })),
  };
});
export const POST = handler(async (c, t, req) => {
  const body = await readJson(req);
  let names: string[] = Array.isArray(body.names) ? (body.names as string[]) : body.name ? [String(body.name)] : [];
  if (body.ungeocoded) {
    const { rows } = await c.query(`select name from item where tenant_id=$1 and item_type='property' and geom is null and coalesce(address,'')<>'' order by modified desc limit 50`, [t]);
    names = rows.map((r) => r.name as string);
  }
  const out: { name: string; ok: boolean; label?: string; error?: string }[] = [];
  for (const n of names.slice(0, 50)) {
    const { rows } = await c.query(`select address, city, state, zip from item where tenant_id=$1 and name=$2`, [t, n]);
    const r = rows[0];
    if (!r?.address) {
      out.push({ name: n, ok: false, error: "No address" });
      continue;
    }
    try {
      const [hit] = await search([r.address, r.city, r.state, r.zip].filter(Boolean).join(", "));
      if (!hit) throw new Error("No match");
      await c.query(`update item set latitude=$3, longitude=$4, county=coalesce(county,$5), zip=coalesce(zip,$6), geocode_source='pelias', modified=now() where tenant_id=$1 and name=$2`, [t, n, hit.lat, hit.lon, hit.county ?? null, hit.postalcode ?? null]);
      out.push({ name: n, ok: true, label: hit.label });
    } catch (e) {
      out.push({ name: n, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { results: out };
});
