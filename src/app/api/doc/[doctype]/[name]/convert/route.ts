// POST /api/doc/[doctype]/[name]/convert — the workflow conversions:
//   CRM Lead -> CRM Deal (+ Organization, + Contact)
//   Quotation -> Sales Order + Sales Invoice (draft)
// Anything else: 400 naming the supported conversions.
import { handler } from "@/lib/route";
import { convertLeadToDeal, convertQuotationToOrder } from "@/lib/workflows";
import { resolveDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  await client.query("begin");
  try {
    let result: unknown;
    if (doctype === "CRM Lead") {
      result = await convertLeadToDeal(client, tenantId, name);
    } else if (doctype === "Quotation") {
      result = await convertQuotationToOrder(client, tenantId, name);
    } else {
      throw new Error(
        `No conversion is implemented for ${doctype}. Supported: CRM Lead -> CRM Deal, Quotation -> Sales Order + Sales Invoice.`
      );
    }
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
