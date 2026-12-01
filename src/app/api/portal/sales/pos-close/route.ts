// POST /api/portal/sales/pos-close {opening_entry} — close a POS register:
// totals submitted POS Invoices in the period by mode of payment and writes
// the POS Closing Entry.
import { handler, readJson } from "@/lib/route";
import { posClose } from "@/lib/workflows";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const opening = String(body.opening_entry ?? "");
  if (!opening) throw new Error("Body needs {opening_entry: <name>}");
  await client.query("begin");
  try {
    const result = await posClose(client, tenantId, opening);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
