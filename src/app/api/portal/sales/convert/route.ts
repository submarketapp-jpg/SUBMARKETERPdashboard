// POST /api/portal/sales/convert {quotation} — portal alias of the Quotation
// convert action (submitted Quotation -> Sales Order + Sales Invoice draft).
import { handler, readJson } from "@/lib/route";
import { convertQuotationToOrder } from "@/lib/workflows";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const quotation = String(body.quotation ?? body.name ?? "");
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
