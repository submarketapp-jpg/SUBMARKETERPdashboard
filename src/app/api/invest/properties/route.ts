// GET /api/invest/properties — property cards, from live Item rows.
// Faceted search: ?q=&property_type=&city=&state=&beds=&property_status=
// &item_group=&min_price=&max_price= (prices in dollars) &limit=&offset=.
// Price is the Item's own list_price_cents column — no API, no mock data.
// Facet counts are computed over the q-filtered set (before facet filters),
// so counts stay stable while you pick facets.
import { handler, parseQuery } from "@/lib/route";

const FACETS: { param: string; column: string }[] = [
  { param: "property_type", column: "property_type" },
  { param: "city", column: "city" },
  { param: "state", column: "state" },
  { param: "property_status", column: "property_status" },
  { param: "beds", column: "beds" },
  { param: "item_group", column: "item_group" },
];

export const GET = handler(async (client, tenantId, req) => {
  const q = parseQuery(req);
  const search = (q.get("q") ?? "").trim();
  const limit = Math.min(Math.max(Number(q.get("limit") ?? 50) || 50, 1), 200);
  const offset = Math.max(Number(q.get("offset") ?? 0) || 0, 0);

  // Base scope: properties in this tenant. item_type='property' is the REI
  // marker; rows without it (older rows) still count as properties.
  const base = `from item where tenant_id = $1 and coalesce(item_type, '') in ('property', '')`;
  const args: unknown[] = [tenantId];
  let n = 1;
  const where: string[] = [];
  if (search) {
    n++;
    where.push(`(item_name ilike $${n} or address ilike $${n} or city ilike $${n} or parcel_apn ilike $${n} or mls_number ilike $${n})`);
    args.push(`%${search}%`);
  }
  const facetWhere: string[] = [];
  for (const f of FACETS) {
    const v = q.get(f.param);
    if (v) {
      n++;
      facetWhere.push(`${f.column} = $${n}`);
      args.push(f.param === "beds" ? Number(v) : v);
    }
  }
  const minPrice = q.get("min_price");
  if (minPrice) {
    n++;
    facetWhere.push(`list_price_cents >= $${n}`);
    args.push(Math.round(Number(minPrice) * 100));
  }
  const maxPrice = q.get("max_price");
  if (maxPrice) {
    n++;
    facetWhere.push(`list_price_cents <= $${n}`);
    args.push(Math.round(Number(maxPrice) * 100));
  }
  const scope = where.length ? `${base} and ${where.join(" and ")}` : base;
  const full = facetWhere.length ? `${scope} and ${facetWhere.join(" and ")}` : scope;

  const totalRes = await client.query(`select count(*)::int as n ${full}`, args);
  const total = totalRes.rows[0].n as number;

  const facets: Record<string, { value: string; count: number }[]> = {};
  for (const f of FACETS) {
    const r = await client.query(
      `select ${f.column} as value, count(*)::int as count ${scope} and ${f.column} is not null and ${f.column}::text <> '' group by ${f.column} order by count desc, ${f.column} asc limit 30`,
      args.slice(0, search ? 2 : 1)
    );
    facets[f.param] = r.rows.map((row) => ({ value: String(row.value), count: row.count }));
  }

  const rowsRes = await client.query(
    `select name, item_name, item_code, item_group, property_type, property_status,
            parcel_apn, mls_number, beds, baths, sqft, lot_sqft, year_built,
            address, city, state, zip, county, list_price_cents, arv_cents,
            mao_cents, repair_estimate_cents, standard_rate, modified
     ${full} order by modified desc limit $${n + 1} offset $${n + 2}`,
    [...args, limit, offset]
  );
  return { total, limit, offset, rows: rowsRes.rows, facets };
});
