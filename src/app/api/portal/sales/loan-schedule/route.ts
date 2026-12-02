// POST /api/portal/sales/loan-schedule {loan} — build the amortization
// schedule for a Loan from its own terms and store it on the Loan Repayment
// Schedule document.
import { handler, readJson } from "@/lib/route";
import { buildLoanSchedule } from "@/lib/lifecycle";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const loan = String(body.loan ?? "");
  if (!loan) throw new Error("Body needs {loan: <name>}");
  await client.query("begin");
  try {
    const result = await buildLoanSchedule(client, tenantId, loan);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
