// PATCH /api/offers/[id] { action, amount_cents?, message?, close_date? }
//   seller: accept | decline | counter
//   buyer:  accept (a counter) | revise | withdraw
import { handler, readJson } from "@/lib/route";
import { notify, logEvent, createContract, type Offer } from "@/lib/offers";

export const PATCH = handler(async (c, t, req, p, user) => {
  const b = await readJson(req);
  const action = String(b.action ?? "");
  const { rows } = await c.query(`select * from app_offer where id=$1 and (listing_tenant=$2 or buyer_tenant=$2) for update`, [p.id, t]);
  const o = rows[0] as Offer | undefined;
  if (!o) throw new Error("Offer not found");
  const seller = o.listing_tenant === t;
  const open = ["submitted", "countered"].includes(o.status);
  if (!open) throw new Error(`This offer is already ${o.status}`);
  const amt = b.amount_cents ? Math.round(Number(b.amount_cents)) : null;
  const msg = b.message ? String(b.message) : null;
  const money = (v: number) => `$${(v / 100).toLocaleString("en-US")}`;
  const other = seller ? o.buyer_tenant : o.listing_tenant;
  const href = seller ? `/app/buy/offers?o=${o.id}` : `/app/sell/offers?o=${o.id}`;

  if (seller && action === "counter") {
    if (!amt) throw new Error("Enter your counter price");
    await c.query(`update app_offer set status='countered', counter_cents=$2, counter_message=$3, counter_close_date=$4, updated_at=now(), expires_at=now()+interval '3 days' where id=$1`, [o.id, amt, msg, b.close_date || null]);
    await logEvent(c, o.id, user.email, "counter", amt, msg);
    await notify(c, other, `Counter offer on ${o.item_label}`, `The seller countered at ${money(amt)}`, href);
    return { status: "countered" };
  }
  if (seller && action === "decline") {
    await c.query(`update app_offer set status='declined', updated_at=now() where id=$1`, [o.id]);
    await logEvent(c, o.id, user.email, "decline", null, msg);
    await notify(c, other, `Offer declined — ${o.item_label}`, msg ?? "The seller declined your offer.", href);
    return { status: "declined" };
  }
  if (action === "accept") {
    // Seller accepts the buyer's offer, or buyer accepts the seller's counter.
    if (seller && o.status !== "submitted") throw new Error("Waiting for the buyer to answer your counter");
    if (!seller && o.status !== "countered") throw new Error("Only the seller can accept this offer");
    const price = o.status === "countered" ? Number(o.counter_cents) : Number(o.amount_cents);
    const close = (o.status === "countered" ? o.counter_close_date : null) ?? o.close_date;
    const contract = await createContract(o, price, close);
    await c.query(`update app_offer set status='accepted', contract_name=$2, updated_at=now() where id=$1`, [o.id, contract]);
    // Every other open offer on the property is declined automatically.
    const { rows: others } = await c.query(`update app_offer set status='declined', counter_message=coalesce(counter_message,'Another offer was accepted.'), updated_at=now() where listing_tenant=$1 and item_name=$2 and id<>$3 and status in ('submitted','countered') returning id, buyer_tenant, item_label`, [o.listing_tenant, o.item_name, o.id]);
    for (const x of others) await notify(c, x.buyer_tenant, `Offer declined — ${x.item_label}`, "The seller accepted another offer.", `/app/buy/offers?o=${x.id}`);
    await logEvent(c, o.id, user.email, "accept", price, msg);
    await notify(c, other, `Offer accepted — ${o.item_label}`, `Accepted at ${money(price)}. The contract is ready.`, href);
    return { status: "accepted", contract };
  }
  if (!seller && action === "revise") {
    if (!amt) throw new Error("Enter your new price");
    await c.query(`update app_offer set status='submitted', amount_cents=$2, message=coalesce($3,message), close_date=coalesce($4, close_date), updated_at=now(), expires_at=now()+interval '3 days' where id=$1`, [o.id, amt, msg, b.close_date || null]);
    await logEvent(c, o.id, user.email, "revise", amt, msg);
    await notify(c, other, `Revised offer on ${o.item_label}`, `${money(amt)} from ${o.buyer_name || o.buyer_email}`, href);
    return { status: "submitted" };
  }
  if (!seller && action === "withdraw") {
    await c.query(`update app_offer set status='withdrawn', updated_at=now() where id=$1`, [o.id]);
    await logEvent(c, o.id, user.email, "withdraw", null, msg);
    await notify(c, other, `Offer withdrawn — ${o.item_label}`, "The buyer withdrew the offer.", href);
    return { status: "withdrawn" };
  }
  throw new Error("That action is not allowed on this offer");
});
