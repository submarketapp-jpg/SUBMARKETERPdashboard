// /api/doc/[doctype]/[name] — get (with child grids + history), patch, delete.
// A submitted or cancelled document cannot be edited or deleted; cancel it
// first (cancel reverses any ledger posting).
import { calculateTotals, setMissingValues } from "@/lib/totals";
import { submitDocument } from "@/lib/lifecycle";
import { handler, readJson } from "@/lib/route";
import { getDoc, getChildRows, updateDoc, deleteDoc, audit } from "@/lib/doc";
import { getFields, knownDocType } from "@/lib/meta";
import { resolveDocType } from "@/lib/meta";

export const GET = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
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
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  const body = await readJson(req);
  const submit = Boolean(body._submit);
  delete body._submit;
  await client.query("begin");
  try {
    const existing = (await getDoc(client, tenantId, doctype, name)) ?? {};
    const sys = new Set(["name", "tenant_id", "creation", "modified", "owner", "docstatus", "idx", "custom_fields"]);
    const merged: Record<string, unknown> = {};
    const fieldnames = new Set((await getFields(tenantId, doctype)).filter((f) => f.fieldtype !== "Table").map((f) => f.fieldname));
    for (const [k, v] of Object.entries(existing)) if (!sys.has(k) && fieldnames.has(k)) merged[k] = v;
    Object.assign(merged, body);
    await setMissingValues(client, tenantId, doctype, merged);
    calculateTotals(doctype, merged);
    await updateDoc(client, tenantId, doctype, name, merged);
    await audit(client, tenantId, doctype, name, "update", { fields: Object.keys(body) });
    if (submit) await submitDocument(client, tenantId, doctype, name);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
  return { doctype, doc: await getDoc(client, tenantId, doctype, name) };
});

export const DELETE = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  await deleteDoc(client, tenantId, doctype, name);
  await audit(client, tenantId, doctype, name, "delete", {});
  return { doctype, name, deleted: true };
});
