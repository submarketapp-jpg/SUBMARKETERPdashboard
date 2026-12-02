// GET /api/portal/expenses — Expense Claims with their line items and
// approval state. Approval does NOT post to the ledger (see the claim's
// approve/reject actions).
import { handler } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows } = await client.query(
    `select name, employee, approval_status, status, total_claimed_amount,
            total_sanctioned_amount, is_paid, posting_date
      from expense_claim where tenant_id = $1 order by posting_date desc nulls last limit 100`,
    [tenantId]
  );
  const totals = rows.reduce(
    (a, r) => ({
      claimed_cents: a.claimed_cents + Number(r.total_claimed_amount ?? 0),
      sanctioned_cents: a.sanctioned_cents + Number(r.total_sanctioned_amount ?? 0),
      pending: a.pending + (r.approval_status === "Pending" ? 1 : 0),
    }),
    { claimed_cents: 0, sanctioned_cents: 0, pending: 0 }
  );
  return { rows, ...totals };
});
