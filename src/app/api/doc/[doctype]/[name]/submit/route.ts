// POST /api/doc/[doctype]/[name]/submit — docstatus 0 -> 1.
// Money docs post to the ledger first; if the bridge fails, the document
// stays draft. Controller hooks with no implementation here block the
// submit and name themselves.
import { handler } from "@/lib/route";
import { submitDocument } from "@/lib/lifecycle";
import { resolveDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  await client.query("begin");
  try {
    const result = await submitDocument(client, tenantId, doctype, name);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
