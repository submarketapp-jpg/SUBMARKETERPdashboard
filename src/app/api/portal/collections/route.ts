// GET /api/portal/collections — the Collections Ledger: balances on
// SUBMITTED Sales Invoices only (drafts are not collectible). No payment
// collection happens here; receiving a payment is POST
// /api/portal/sales/receive-payment.
import { handler } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows } = await client.query(
    `select name, customer, posting_date, due_date, grand_total, paid_amount,
            outstanding_amount, status
      from sales_invoice where tenant_id = $1 and docstatus = 1
        and outstanding_amount > 0
      order by due_date asc nulls last, posting_date desc`,
    [tenantId]
  );
  const total = rows.reduce((n, r) => n + Number(r.outstanding_amount ?? 0), 0);
  return { rows, total_outstanding_cents: total, count: rows.length };
});
