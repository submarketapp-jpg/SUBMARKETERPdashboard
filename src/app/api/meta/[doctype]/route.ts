// GET /api/meta/[doctype]?manage=1 — the runtime metadata for a DocType:
// fields from app_docfield_render (tenant override wins, layout rows
// included), autoname rule, submittable/virtual flags, list-view columns,
// controller hooks, AND the Desk behavior layer: actions (buttons),
// links (related-record pills), scripts (field triggers + form events),
// doc_events (hooks.py registrations), is_tree/default_view/title_field.
// ?manage=1 also returns the raw app_docfield rows (the Studio view).
import { handler, parseQuery } from "@/lib/route";
import { getFields, getDocTypeRow, knownDocType, getActions, getLinks, getScripts, getDocEvents } from "@/lib/meta";
import { hooksFor } from "@/lib/lifecycle";
import { resolveDocType } from "@/lib/meta";

export const GET = handler(async (client, tenantId, req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const fields = await getFields(tenantId, doctype);
  const row = await getDocTypeRow(tenantId, doctype);
  const [actions, links, scripts, docEvents] = await Promise.all([
    getActions(tenantId, doctype),
    getLinks(tenantId, doctype),
    getScripts(tenantId, doctype),
    getDocEvents(tenantId, doctype),
  ]);
  const manage = parseQuery(req).get("manage") === "1";
  let raw: unknown = undefined;
  if (manage) {
    const { rows } = await client.query(
      `select * from app_docfield where doctype = $2 and (tenant_id = $1 or tenant_id is null)
        order by (tenant_id is null), idx`,
      [tenantId, doctype]
    );
    raw = rows;
  }
  return {
    doctype,
    table: info.table,
    module: info.module,
    autoname: info.autoname,
    is_submittable: info.is_submittable,
    is_virtual: info.is_virtual,
    is_tree: row?.is_tree ?? false,
    default_view: row?.default_view ?? "",
    title_field: row?.title_field ?? "",
    search_fields: row?.search_fields ?? "",
    fields,
    list_view: fields.filter((f) => f.in_list_view && !["Tab Break", "Section Break", "Column Break", "HTML", "Button", "Heading", "Fold"].includes(f.fieldtype)).map((f) => f.fieldname),
    hooks: hooksFor(doctype),
    actions,
    links,
    scripts,
    doc_events: docEvents,
    ...(row ? { app_doctype: row } : {}),
    ...(manage ? { raw } : {}),
  };
});
