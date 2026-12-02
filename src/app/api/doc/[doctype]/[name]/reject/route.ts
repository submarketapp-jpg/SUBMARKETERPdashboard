// POST /api/doc/Expense Claim/[name]/reject — sets approval_status=Rejected.
// Rejection does not delete the claim and does not touch the ledger.
import { handler } from "@/lib/route";
import { setExpenseApproval } from "@/lib/workflows";
import { resolveDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  if (doctype !== "Expense Claim") {
    throw new Error(`Reject applies to Expense Claim, not ${doctype}`);
  }
  return { doc: await setExpenseApproval(client, tenantId, name, "Rejected") };
});
