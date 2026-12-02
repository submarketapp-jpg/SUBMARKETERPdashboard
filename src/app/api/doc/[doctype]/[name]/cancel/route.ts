// POST /api/doc/[doctype]/[name]/cancel — docstatus 1 -> 2.
// Any ledger posting is reversed first (acct_reverse_entry); a failed
// reversal blocks the cancel so the books never diverge from the document.
import { handler } from "@/lib/route";
import { cancelDocument } from "@/lib/lifecycle";
import { resolveDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  await client.query("begin");
  try {
    const result = await cancelDocument(client, tenantId, doctype, name);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
