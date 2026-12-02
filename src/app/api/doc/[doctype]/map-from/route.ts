// /api/doc/[doctype]/map-from — the generic "Create X from Y" behind
// every Desk route_new_doc button (frappe.model.open_mapped_doc).
// The pair (source, target) must exist in app_docaction with
// action_type='route_new_doc' — the endpoint only performs mappings the
// parsed Desk metadata actually defines, never an arbitrary copy.
// Copy rule (Frappe's get_mapped_doc, generic form): every target field
// whose fieldname also exists on the source is copied from the source
// document; a Link field on the target that points at the source DocType
// is set to the source document's name; Table fields with the same
// fieldname AND the same child DocType copy their child rows. System
// columns (name, docstatus, tenant, owner, timestamps, idx, naming
// series) are never copied.
// GET returns the mapped payload WITHOUT inserting — Desk's
// open_mapped_doc opens the new form pre-filled; the user saves it
// (validation happens on Create, like any new document).
// POST applies the same mapping and inserts the draft immediately
// (server-side callers); the copied field list is returned either way,
// so the form can say exactly what came from where.
import { PoolClient } from "pg";
import { handler, readJson, parseQuery } from "@/lib/route";
import { getDoc, getChildRows, insertDoc, audit } from "@/lib/doc";
import { getFields, knownDocType, LAYOUT_TYPES } from "@/lib/meta";
import { resolveDocType } from "@/lib/meta";

const SYSTEM = new Set([
  "name", "docstatus", "tenant_id", "owner", "creation", "modified",
  "modified_by", "idx", "naming_series", "custom_fields",
]);

async function computeMapping(
  client: PoolClient,
  tenantId: string,
  sourceDoctype: string,
  sourceName: string,
  targetDoctype: string
): Promise<{ payload: Record<string, unknown>; copied: string[]; label: string }> {
  if (sourceDoctype === targetDoctype) throw new Error("Cannot map a document to its own DocType — use Duplicate instead");
  const target = knownDocType(targetDoctype);
  const source = knownDocType(sourceDoctype);
  if (!target) throw new Error(`Unknown DocType: ${targetDoctype}`);
  if (!source) throw new Error(`Unknown DocType: ${sourceDoctype}`);
  if (target.is_virtual) throw new Error(`${targetDoctype} is a virtual DocType — it has no form to create`);
  // The mapping must be a real Desk action, not an invented one.
  const { rows: acts } = await client.query(
    `select label, coalesce(field_map,'{}'::jsonb) as field_map from app_docaction
      where doctype = $1 and target_doctype = $2 and action_type = 'route_new_doc'
        and (tenant_id is null or tenant_id = $3) limit 1`,
    [sourceDoctype, targetDoctype, tenantId]
  );
  if (acts.length === 0) {
    throw new Error(`No mapped-doc action from ${sourceDoctype} to ${targetDoctype} exists in the Desk metadata (app_docaction)`);
  }
  const label = (acts[0] as { label: string }).label;
  const src = await getDoc(client, tenantId, sourceDoctype, sourceName);
  if (!src) throw new Error(`${sourceDoctype} ${sourceName} not found`);
  const tfields = await getFields(tenantId, targetDoctype);
  const sfields = await getFields(tenantId, sourceDoctype);
  const sByName = new Map(sfields.map((f) => [f.fieldname, f]));
  const payload: Record<string, unknown> = {};
  const copied: string[] = [];
  for (const f of tfields) {
    if (LAYOUT_TYPES.has(f.fieldtype)) continue;
    if (SYSTEM.has(f.fieldname)) continue;
    if (f.fieldtype === "Table") {
      const sf = sByName.get(f.fieldname);
      if (!sf || sf.fieldtype !== "Table") continue;
      const rows = await getChildRows(client, tenantId, sourceDoctype, sourceName, f.fieldname);
      if (rows.length === 0) continue;
      // The child DocTypes may differ (Sales Invoice Item -> Delivery Note
      // Item): copy each row keeping only non-system keys — insertChildRow
      // drops keys the target child table does not have, so shared
      // fieldnames (item_code, qty, rate, amount, ...) survive and the
      // rest are dropped, exactly like Frappe's mapped-doc field map.
      // And a Link field on the TARGET child that points back at the
      // source DocType (Delivery Note Item.against_sales_invoice) is set
      // to the source document — that is the line-level back-reference
      // Frappe's mapper writes, and it is what makes the source form's
      // "Delivery Note" pill count this document.
      const targetChildFields = await getFields(tenantId, f.options);
      const backLinks = targetChildFields.filter(
        (x) => x.fieldtype === "Link" && x.options === sourceDoctype
      );
      payload[f.fieldname] = rows.map((r) => {
        const { name: _n, tenant_id: _t, parent: _p, parentfield: _pf, parenttype: _pt, idx: _i, owner: _o, creation: _c, modified: _m, modified_by: _mb, docstatus: _d, ...rest } = r;
        for (const bl of backLinks) {
          if (rest[bl.fieldname] === null || rest[bl.fieldname] === undefined || rest[bl.fieldname] === "") {
            rest[bl.fieldname] = sourceName;
          }
        }
        return rest;
      });
      copied.push(f.fieldname);
      continue;
    }
    // A Link back to the source DocType points at the source document.
    if (f.fieldtype === "Link" && f.options === sourceDoctype) {
      payload[f.fieldname] = sourceName;
      copied.push(`${f.fieldname} (→ ${sourceDoctype} ${sourceName})`);
      continue;
    }
    const sf = sByName.get(f.fieldname);
    if (!sf || LAYOUT_TYPES.has(sf.fieldtype)) continue;
    const v = src[f.fieldname];
    if (v === null || v === undefined || v === "") continue;
    // A Select value is only carried over when the target's option list
    // accepts it (Loan Application.status "Approved" is not a Loan status).
    if (f.fieldtype === "Select" && f.options) {
      const opts = String(f.options).split("\n").map((o) => o.trim()).filter(Boolean);
      if (opts.length && !opts.includes(String(v))) continue;
    }
    payload[f.fieldname] = v;
    copied.push(f.fieldname);
  }
  // The CRM "<doc>_from" selector pattern (what Frappe's open_mapped_doc
  // fieldmap writes for Customer → Opportunity / Lead → Opportunity / …):
  // a "source selector" on the target — a Select whose options list the
  // source DocType, or a Link to the DocType registry itself — paired with
  // a Dynamic Link whose options point at that selector means "this record
  // came from a <source DocType>": the selector is set to the source
  // DocType name and the dynamic link to the source document's name
  // (Opportunity.opportunity_from + party_name, CRM Deal.lead_name, …).
  // An explicit app_docaction.field_map row (when one was captured from
  // the client script) is applied on top of it, and wins.
  const selector = tfields.find(
    (f) =>
      (f.fieldtype === "Select" && f.options
        && f.options.split("\n").map((s) => s.trim()).includes(sourceDoctype))
      || (f.fieldtype === "Link" && f.options === "DocType")
  );
  if (selector) {
    const dyn = tfields.find(
      (x) => x.fieldtype === "Dynamic Link" && x.options === selector.fieldname
    );
    if (dyn) {
      payload[selector.fieldname] = sourceDoctype;
      payload[dyn.fieldname] = sourceName;
      copied.push(`${selector.fieldname} = ${sourceDoctype} (source selector)`);
      copied.push(`${dyn.fieldname} = ${sourceName} (source selector)`);
    }
  }
  const fieldMap = (acts[0] as { field_map?: Record<string, string> }).field_map;
  if (fieldMap && typeof fieldMap === "object" && Object.keys(fieldMap).length > 0) {
    for (const [tField, sExpr] of Object.entries(fieldMap)) {
      if (typeof sExpr !== "string") continue;
      // "<source fieldname>" copies the field; a literal (the source DocType
      // name, "Customer") is written as-is — Frappe fieldmaps carry both.
      payload[tField] = sExpr in src ? src[sExpr] : sExpr;
      copied.push(`${tField} (field_map: ${sExpr})`);
    }
  }
  // Required (or defaulted) target fields the source could not fill:
  // apply the target's own JSON defaults — "Today" / "Now" resolve to
  // the current date/time, exactly as a new document in Desk gets them.
  for (const f of tfields) {
    if (LAYOUT_TYPES.has(f.fieldtype)) continue;
    if (SYSTEM.has(f.fieldname)) continue;
    if (payload[f.fieldname] !== undefined) continue;
    const dv = f.default_value;
    if (!dv) continue;
    if (dv === "Today" && (f.fieldtype === "Date" || f.fieldtype === "Datetime")) {
      payload[f.fieldname] = new Date().toISOString().slice(0, 10);
    } else if (dv === "Now" && f.fieldtype === "Time") {
      payload[f.fieldname] = new Date().toTimeString().slice(0, 8);
    } else if (dv === "Now" && f.fieldtype === "Datetime") {
      payload[f.fieldname] = new Date().toISOString();
    } else if (dv !== "Today" && dv !== "Now") {
      payload[f.fieldname] = dv;
    }
    if (payload[f.fieldname] !== undefined) copied.push(`${f.fieldname} (default: ${dv})`);
  }
  return { payload, copied, label };
}

export const GET = handler(async (client, tenantId, req, params) => {
  const targetDoctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const q = parseQuery(req);
  const sourceDoctype = q.get("source_doctype") ?? "";
  const sourceName = q.get("source_name") ?? "";
  if (!sourceDoctype || !sourceName) throw new Error("source_doctype and source_name are required");
  const { payload, copied } = await computeMapping(client, tenantId, sourceDoctype, sourceName, targetDoctype);
  return {
    doctype: targetDoctype,
    mapped_from: { doctype: sourceDoctype, name: sourceName },
    payload,
    copied_fields: copied,
  };
});

export const POST = handler(async (client, tenantId, req, params) => {
  const targetDoctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const body = await readJson(req);
  const sourceDoctype = String(body.source_doctype ?? "");
  const sourceName = String(body.source_name ?? "");
  if (!sourceDoctype || !sourceName) throw new Error("source_doctype and source_name are required");
  const { payload, copied, label } = await computeMapping(client, tenantId, sourceDoctype, sourceName, targetDoctype);
  await client.query("begin");
  try {
    const created = await insertDoc(client, tenantId, targetDoctype, payload);
    await audit(client, tenantId, targetDoctype, created.name, "map_from", {
      mapped_from: { doctype: sourceDoctype, name: sourceName },
      action: label,
      copied_fields: copied,
    });
    await client.query("commit");
    return { doctype: targetDoctype, doc: created, mapped_from: { doctype: sourceDoctype, name: sourceName }, copied_fields: copied };
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
