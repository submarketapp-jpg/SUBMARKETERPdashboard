// /api/offers — GET ?side=seller|buyer[&item=] lists offers on my listings
// (seller) or offers I made (buyer). POST makes an offer on a listed property.
import { handler, readJson, parseQuery } from "@/lib/route";
import { notify, logEvent, CONTINGENCY_LABELS } from "@/lib/offers";

export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const side = q.get("side") === "buyer" ? "buyer" : "seller";
  const args: unknown[] = [t];
  let extra = "";
  if (q.get("item")) {
    args.push(q.get("item"));
    extra = ` and item_name = $2`;
  }
  const { rows } = await c.query(
    `select o.*, (select json_agg(e order by e.created_at) from app_offer_event e where e.offer_id = o.id) events
       from app_offer o where ${side === "seller" ? "listing_tenant" : "buyer_tenant"} = $1${extra} order by updated_at desc limit 200`,
    args as never[]
  );
  return { side, offers: rows, contingencies: CONTINGENCY_LABELS };
});

export const POST = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const listing = String(b.listing_tenant ?? "");
  const item = String(b.item ?? "");
  const amount = Math.round(Number(b.amount_cents));
  if (!listing || !item) throw new Error("Choose a listed property");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter your offer price");
  const { rows } = await c.query(`select name, item_name, address, city, state, list_price_cents from item where tenant_id=$1 and name=$2 and listed_at is not null and item_type='property'`, [listing, item]);
  if (!rows[0]) throw new Error("This property is not listed for sale");
  if (listing === t) throw new Error("You cannot make an offer on your own listing");
  const p = rows[0];
  const label = [p.address || p.item_name, p.city, p.state].filter(Boolean).join(", ");
  const cont = (Array.isArray(b.contingencies) ? b.contingencies : []).map(String).filter((k: string) => k in CONTINGENCY_LABELS);
  const { rows: ins } = await c.query(
    `insert into app_offer (listing_tenant, item_name, item_label, buyer_tenant, buyer_user, buyer_email, buyer_name, amount_cents, earnest_cents, financing, down_payment_pct, close_date, inspection_days, contingencies, message, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now() + interval '3 days') returning id`,
    [listing, item, label, t, user.id, user.email, user.name || null, amount, b.earnest_cents ? Math.round(Number(b.earnest_cents)) : null, String(b.financing ?? "cash"),
      b.down_payment_pct ? Number(b.down_payment_pct) : null, b.close_date || null, b.inspection_days ? Number(b.inspection_days) : null, cont, b.message ? String(b.message) : null]
  );
  const id = ins[0].id as string;
  await logEvent(c, id, user.email, "offer", amount, b.message ? String(b.message) : null);
  await notify(c, listing, `New offer on ${label}`, `$${(amount / 100).toLocaleString("en-US")} from ${user.name || user.email}`, `/app/sell/offers?o=${id}`);
  return { id };
});
