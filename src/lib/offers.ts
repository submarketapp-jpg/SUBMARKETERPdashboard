// lib/offers.ts — offer lifecycle across the buyer's and seller's workspaces.
//   submitted → countered ⇄ submitted (buyer revises) → accepted | declined | withdrawn
// Accepting creates the Contract in the seller's workspace.
import { PoolClient } from "pg";
import { withTenant } from "./db";
import { insertDoc } from "./doc";

export type Offer = {
  id: string; listing_tenant: string; item_name: string; item_label: string | null; buyer_tenant: string; buyer_email: string; buyer_name: string | null;
  amount_cents: number; earnest_cents: number | null; financing: string; down_payment_pct: number | null; close_date: string | null; inspection_days: number | null;
  contingencies: string[]; message: string | null; status: string; counter_cents: number | null; counter_message: string | null; counter_close_date: string | null;
  contract_name: string | null; created_at: string; updated_at: string;
};

export const CONTINGENCY_LABELS: Record<string, string> = {
  inspection: "Inspection contingency",
  financing: "Financing / loan approval contingency",
  appraisal: "Appraisal contingency",
  sale_of_home: "Sale of buyer's current home",
  title: "Clear title",
  hoa_review: "HOA document review",
  insurance: "Insurability",
};

export async function notify(c: PoolClient, tenant: string, subject: string, body: string, href: string) {
  await c.query(`insert into app_notification (tenant_id, subject, body, href, kind) values ($1,$2,$3,$4,'offer')`, [tenant, subject, body, href]);
}

export async function logEvent(c: PoolClient, offer: string, actor: string, action: string, amount: number | null, note: string | null) {
  await c.query(`insert into app_offer_event (offer_id, actor, action, amount_cents, note) values ($1,$2,$3,$4,$5)`, [offer, actor, action, amount, note]);
}

/** Accepted offer → Customer (the buyer) + Contract with a fulfilment checklist, in the seller's workspace. */
export async function createContract(o: Offer, price: number, closeDate: string | null): Promise<string> {
  return withTenant(o.listing_tenant, async (c) => {
    const party = o.buyer_name || o.buyer_email;
    const { rows: ex } = await c.query(`select name from customer where tenant_id=$1 and (customer_name=$2 or email_id=$3) limit 1`, [o.listing_tenant, party, o.buyer_email]).catch(() => ({ rows: [] as { name: string }[] }));
    let customer = ex[0]?.name as string | undefined;
    if (!customer) {
      const cu = await insertDoc(c, o.listing_tenant, "Customer", { customer_name: party, customer_type: "Individual" }, { owner: o.buyer_email });
      customer = String(cu.name);
    }
    const reqs = [
      ...o.contingencies.map((k) => CONTINGENCY_LABELS[k] ?? k),
      "Earnest money deposited with escrow",
      "Title search and commitment",
      "Final walkthrough",
      "Closing documents signed",
      "Funds disbursed and deed recorded",
    ];
    const today = new Date().toISOString().slice(0, 10);
    const terms = `<p>Purchase and sale of <b>${o.item_label ?? o.item_name}</b> to ${party} for <b>$${(price / 100).toLocaleString("en-US")}</b>, ${o.financing.replace(/_/g, " ")} financing${o.earnest_cents ? `, earnest money $${(o.earnest_cents / 100).toLocaleString("en-US")}` : ""}.</p><p>Target closing: ${closeDate ?? "to be scheduled"}.${o.inspection_days ? ` Inspection period: ${o.inspection_days} days.` : ""}</p>`;
    const doc = await insertDoc(c, o.listing_tenant, "Contract", {
      party_type: "Customer", party_name: customer, party_full_name: party, status: "Unsigned", fulfilment_status: "Unfulfilled",
      start_date: today, end_date: closeDate, contract_terms: terms, requires_fulfilment: 1, fulfilment_deadline: closeDate,
      fulfilment_terms: reqs.map((r, i) => ({ requirement: r, fulfilled: 0, idx: i + 1 })),
      property: o.item_name, sale_price_cents: price, earnest_money_cents: o.earnest_cents, financing: o.financing, offer_id: o.id,
    }, { owner: o.buyer_email });
    await c.query(`update item set property_status='under_contract', modified=now() where tenant_id=$1 and name=$2`, [o.listing_tenant, o.item_name]);
    return String(doc.name);
  });
}
