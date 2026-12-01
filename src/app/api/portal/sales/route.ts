// GET /api/portal/sales — the sales pipeline: quotations, orders, invoices
// with live totals. POST /api/portal/sales/convert {quotation} converts a
// submitted quotation (alias of the doc convert action).
import { handler, readJson } from "@/lib/route";
import { convertQuotationToOrder } from "@/lib/workflows";

export const GET = handler(async (client, tenantId) => {
  const q = async (sql: string) => {
    const { rows } = await client.query(sql, [tenantId]);
    return rows;
  };
  const quotations = await q(
    `select name, party_name, quotation_to, status, grand_total, transaction_date, docstatus
      from quotation where tenant_id = $1 order by transaction_date desc nulls last limit 50`
  );
  const orders = await q(
    `select name, customer, status, delivery_status, billing_status, grand_total, transaction_date, docstatus
      from sales_order where tenant_id = $1 order by transaction_date desc nulls last limit 50`
  );
  const invoices = await q(
    `select name, customer, status, grand_total, paid_amount, outstanding_amount, posting_date, docstatus
      from sales_invoice where tenant_id = $1 order by posting_date desc nulls last limit 50`
  );
  const billed = invoices.reduce((n, r) => n + Number(r.grand_total ?? 0), 0);
  const collected = invoices.reduce((n, r) => n + Number(r.paid_amount ?? 0), 0);
  return {
    quotations,
    orders,
    invoices,
    totals: { billed_cents: billed, collected_cents: collected, outstanding_cents: billed - collected },
  };
});

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const quotation = String(body.quotation ?? "");
  if (!quotation) throw new Error("Body needs {quotation: <name>}");
  await client.query("begin");
  try {
    const result = await convertQuotationToOrder(client, tenantId, quotation);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
