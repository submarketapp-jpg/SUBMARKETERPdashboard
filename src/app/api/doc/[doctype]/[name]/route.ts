// /api/doc/[doctype]/[name] — get (with child grids + history), patch, delete.
// A submitted or cancelled document cannot be edited or deleted; cancel it
// first (cancel reverses any ledger posting).
import { handler, readJson } from "@/lib/route";
import { getDoc, getChildRows, updateDoc, deleteDoc, audit } from "@/lib/doc";
import { getFields, knownDocType } from "@/lib/meta";

export const GET = handler(async (client, tenantId, _req, params) => {
  const doctype = decodeURIComponent(params.doctype);
  const name = decodeURIComponent(params.name);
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
  return { doctype, doc, children, history };
});

export const PATCH = handler(async (client, tenantId, req, params) => {
  const doctype = decodeURIComponent(params.doctype);
  const name = decodeURIComponent(params.name);
  const body = await readJson(req);
  const updated = await updateDoc(client, tenantId, doctype, name, body);
  await audit(client, tenantId, doctype, name, "update", { fields: Object.keys(body) });
  return { doctype, doc: updated };
});

export const DELETE = handler(async (client, tenantId, _req, params) => {
  const doctype = decodeURIComponent(params.doctype);
  const name = decodeURIComponent(params.name);
  await deleteDoc(client, tenantId, doctype, name);
  await audit(client, tenantId, doctype, name, "delete", {});
  return { doctype, name, deleted: true };
});
