// /api/deals — property sale contracts (from accepted offers) for the seller
// portal. GET ?item= lists contracts with their fulfilment checklist.
// PATCH { contract, row?, fulfilled?, notes?, status?, end_date? } ticks a
// checklist item (fulfilment_status follows: Unfulfilled → Partially →
// Fulfilled) or updates the contract status / closing date.
import { handler, parseQuery, readJson } from "@/lib/route";

export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const args: unknown[] = [t];
  let extra = "";
  if (q.get("item")) { args.push(q.get("item")); extra = " and k.property = $2"; }
  const { rows } = await c.query(
    `select k.name, k.party_name, k.party_full_name, k.status, k.fulfilment_status, k.start_date, k.end_date, k.property, k.sale_price_cents, k.earnest_money_cents, k.financing, k.offer_id, k.creation,
            i.item_name, i.address, i.city, i.state, i.latitude lat, i.longitude lon,
            coalesce((select json_agg(json_build_object('name', r.name, 'requirement', r.requirement, 'fulfilled', r.fulfilled, 'notes', r.notes) order by r.idx)
                        from contract_fulfilment_checklist r where r.tenant_id = k.tenant_id and r.parent = k.name and r.parenttype = 'Contract'), '[]') checklist
       from contract k left join item i on i.tenant_id = k.tenant_id and i.name = k.property
      where k.tenant_id = $1 and k.property is not null${extra} order by k.creation desc limit 100`,
    args as never[]
  );
  return { deals: rows };
});

export const PATCH = handler(async (c, t, req) => {
  const b = await readJson(req);
  const k = String(b.contract ?? "");
  const { rows } = await c.query(`select name, property from contract where tenant_id=$1 and name=$2`, [t, k]);
  if (!rows[0]) throw new Error("Contract not found");
  if (b.row) {
    await c.query(`update contract_fulfilment_checklist set fulfilled=coalesce($4::boolean, fulfilled), notes=coalesce($5, notes), modified=now() where tenant_id=$1 and parent=$2 and name=$3`,
      [t, k, String(b.row), b.fulfilled == null ? null : Boolean(b.fulfilled), b.notes == null ? null : String(b.notes)]);
    const { rows: s } = await c.query(`select count(*)::int n, count(*) filter (where fulfilled::text in ('true','1'))::int done from contract_fulfilment_checklist where tenant_id=$1 and parent=$2`, [t, k]);
    const st = s[0].done === 0 ? "Unfulfilled" : s[0].done === s[0].n ? "Fulfilled" : "Partially Fulfilled";
    await c.query(`update contract set fulfilment_status=$3, modified=now() where tenant_id=$1 and name=$2`, [t, k, st]);
    if (st === "Fulfilled" && rows[0].property) await c.query(`update item set property_status='sold', listed_at=null, modified=now() where tenant_id=$1 and name=$2`, [t, rows[0].property]);
  }
  if (b.status && ["Unsigned", "Active", "Inactive", "Cancelled"].includes(String(b.status))) {
    await c.query(`update contract set status=$3, is_signed=$4, signed_on=case when $3='Active' then coalesce(signed_on, now()) else signed_on end, modified=now() where tenant_id=$1 and name=$2`, [t, k, b.status, b.status === "Active" ? 1 : 0]);
    if (b.status === "Cancelled" && rows[0].property) await c.query(`update item set property_status='active', modified=now() where tenant_id=$1 and name=$2 and property_status='under_contract'`, [t, rows[0].property]);
  }
  if (b.end_date) await c.query(`update contract set end_date=$3, fulfilment_deadline=$3, modified=now() where tenant_id=$1 and name=$2`, [t, k, b.end_date]);
  return { ok: true };
});
