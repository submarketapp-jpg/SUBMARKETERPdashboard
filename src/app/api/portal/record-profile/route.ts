// GET /api/portal/record-profile?doctype=<DocType>&name=<name> — the portal
// record profile: the document, its child grids, its workflow actions, and
// its audit history. Same source of truth as /api/doc, portal-shaped.
import { handler, parseQuery } from "@/lib/route";
import { getDoc, getChildRows } from "@/lib/doc";
import { getFields, knownDocType } from "@/lib/meta";
import { hooksFor } from "@/lib/lifecycle";

export const GET = handler(async (client, tenantId, req) => {
  const q = parseQuery(req);
  const doctype = q.get("doctype") ?? "";
  const name = q.get("name") ?? "";
  if (!doctype || !name) throw new Error("Pass ?doctype=<DocType>&name=<name>");
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const doc = await getDoc(client, tenantId, doctype, name);
  if (!doc) throw new Error(`${doctype} ${name} not found`);
  const fields = await getFields(tenantId, doctype);
  const children: Record<string, unknown[]> = {};
  for (const f of fields) {
    if (f.fieldtype === "Table") {
      children[f.fieldname] = await getChildRows(client, tenantId, doctype, name, f.fieldname);
    }
  }
  const { rows: history } = await client.query(
    `select action, actor, changes, created_at from app_audit
      where tenant_id = $1 and doctype = $2 and name = $3 order by created_at desc limit 50`,
    [tenantId, doctype, name]
  );
  const actions: string[] = [];
  if (info.is_submittable && doc.docstatus === 0) actions.push("submit");
  if (info.is_submittable && doc.docstatus === 1) actions.push("cancel");
  if (doctype === "CRM Lead") actions.push("convert");
  if (doctype === "Quotation" && doc.docstatus === 1) actions.push("convert");
  if (doctype === "Expense Claim") actions.push("approve", "reject");
  if (doctype === "Opportunity") actions.push("underwrite");
  if (doctype === "Sales Invoice" && doc.docstatus === 1) actions.push("receive_payment");
  if (doctype === "Loan") actions.push("loan_schedule");
  return { doctype, doc, children, history, hooks: hooksFor(doctype), actions };
});
