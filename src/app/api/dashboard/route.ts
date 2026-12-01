// GET /api/dashboard?days=30 — real aggregates from this tenant's rows.
// All money is integer cents; the client divides by 100. Nothing here is
// seeded: an empty tenant returns zeros, honestly.
import { handler, parseQuery } from "@/lib/route";

export const GET = handler(async (client, tenantId, req) => {
  const days = Math.min(Math.max(Number(parseQuery(req).get("days") ?? 30) || 30, 1), 365);
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const one = async (sql: string, params: unknown[] = []) => {
    const { rows } = await client.query(sql, params as never[]);
    return rows[0] ?? {};
  };
  const props = await one(
    `select count(*)::int as total,
            count(*) filter (where item_type = 'property')::int as properties,
            coalesce(sum(list_price_cents) filter (where item_type = 'property'),0)::bigint as list_value_cents
     from item where tenant_id = $1`,
    [tenantId]
  );
  const deals = await one(
    `select count(*)::int as total,
            count(*) filter (where status = 'Open')::int as open,
            coalesce(sum(opportunity_amount),0)::bigint as pipeline_cents,
            coalesce(sum(offer_cents),0)::bigint as offers_cents
     from opportunity where tenant_id = $1 and creation >= $2`,
    [tenantId, since]
  );
  const sales = await one(
    `select count(*)::int as invoices,
            coalesce(sum(grand_total),0)::bigint as billed_cents,
            coalesce(sum(paid_amount),0)::bigint as collected_cents,
            coalesce(sum(outstanding_amount),0)::bigint as outstanding_cents
     from sales_invoice where tenant_id = $1 and creation >= $2`,
    [tenantId, since]
  );
  const loans = await one(
    `select count(*)::int as total,
            coalesce(sum(loan_amount),0)::bigint as principal_cents,
            coalesce(sum(disbursed_amount),0)::bigint as disbursed_cents,
            coalesce(sum(total_amount_paid),0)::bigint as repaid_cents
     from loan where tenant_id = $1`,
    [tenantId]
  );
  const leads = await one(
    `select count(*)::int as total,
            count(*) filter (where converted = true)::int as converted
     from crm_lead where tenant_id = $1 and creation >= $2`,
    [tenantId, since]
  );
  const { rows: recent } = await client.query(
    `select 'Opportunity' as doctype, name, opportunity_amount as amount_cents, status, creation
       from opportunity where tenant_id = $1
      union all
     select 'Sales Invoice', name, grand_total, status, creation
       from sales_invoice where tenant_id = $1
      order by creation desc limit 10`,
    [tenantId]
  );
  return {
    days,
    properties: props,
    deals,
    sales,
    loans,
    leads,
    recent,
  };
});
