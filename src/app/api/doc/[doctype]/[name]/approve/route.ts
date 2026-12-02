// POST /api/doc/Expense Claim/[name]/approve and /reject.
// Approval sets approval_status only — it does NOT post to the ledger.
// Payment posts separately via Payment Entry on submit.
import { handler } from "@/lib/route";
import { setExpenseApproval } from "@/lib/workflows";
import { resolveDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  if (doctype !== "Expense Claim") {
    throw new Error(`Approve applies to Expense Claim, not ${doctype}`);
  }
  return { doc: await setExpenseApproval(client, tenantId, name, "Approved") };
});
