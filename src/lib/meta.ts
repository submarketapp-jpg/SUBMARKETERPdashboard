// lib/meta.ts — DocType metadata, read from the database at runtime.
// The renderer never hard-codes a field list: forms and lists read
// app_docfield_render (the view over app_doctype/app_docfield), so adding a
// field in Schema Studio changes the UI with no code and no migration.
// The static map in lib/doctypes-meta.ts (generated from doctypes.json) is
// only the DocType -> table/validation layer.
import { pool } from "./db";
import { DOCTYPES, tableFor } from "./doctypes-meta";

export type DocField = {
  fieldname: string;
  label: string;
  fieldtype: string;
  options: string;
  reqd: boolean;
  in_list_view: boolean;
  idx: number;
  ui_input: string;
  pg_type_hint: string;
  // Desk behavior columns (app_docfield_render, 2026-11-30 fix).
  depends_on: string;
  mandatory_depends_on: string;
  read_only_depends_on: string;
  fetch_from: string;
  fetch_if_empty: boolean;
  default_value: string;
  description: string;
  hidden: boolean;
  read_only: boolean;
  in_standard_filter: boolean;
  collapsible: boolean;
};

// Layout-only fieldtypes: no physical column, but they ARE in app_docfield
// so the renderer can build tabs / sections / columns. They are never
// payload fields — splitPayload skips them instead of rejecting them.
export const LAYOUT_TYPES = new Set([
  "Tab Break", "Section Break", "Column Break", "HTML", "Button", "Heading", "Fold",
]);

export type DocAction = {
  label: string;
  button_group: string;
  action_type: string;
  target_doctype: string | null;
  condition_expr: string;
  handler: string;
  source_file: string;
};

export type DocLink = {
  link_doctype: string;
  link_fieldname: string;
  link_group: string;
  source: string;
};

export type DocScript = {
  trigger_field: string | null;
  trigger_event: string;
  trigger_type: string;
  handler: string;
  source_file: string;
};

export type DocEvent = {
  event: string;
  handler: string;
  app: string;
};

export type DocTypeInfo = {
  name: string;
  module: string;
  autoname: string;
  is_submittable: boolean;
  is_virtual: boolean;
  table: string;
  is_tree: boolean;
  default_view: string;
  title_field: string;
  search_fields: string;
};

export function knownDocType(name: string): DocTypeInfo | null {
  const d = DOCTYPES[name];
  if (!d) return null;
  return {
    name,
    module: d.module,
    autoname: d.autoname,
    is_submittable: d.is_submittable,
    is_virtual: d.is_virtual,
    table: d.table,
    is_tree: false,
    default_view: "",
    title_field: "",
    search_fields: "",
  };
}

export function docTable(name: string): string | null {
  return tableFor(name);
}

export async function getFields(
  tenantId: string,
  doctype: string
): Promise<DocField[]> {
  // Tenant override rows (tenant_id set) win over the global template rows
  // (tenant_id null): order by (tenant_id is null), idx and take the last
  // row per fieldname — the same rule the SQL header documents.
  // Includes layout rows (Tab/Section/Column Break, HTML, Button): the
  // renderer needs them to lay out the form; splitPayload skips them.
  const { rows } = await pool.query(
    `select fieldname, label, fieldtype, options, reqd, in_list_view, idx,
            ui_input, pg_type_hint, coalesce(depends_on,'') as depends_on,
            coalesce(mandatory_depends_on,'') as mandatory_depends_on,
            coalesce(read_only_depends_on,'') as read_only_depends_on,
            coalesce(fetch_from,'') as fetch_from,
            coalesce(fetch_if_empty,false) as fetch_if_empty,
            coalesce(default_value,'') as default_value,
            coalesce(description,'') as description,
            coalesce(hidden,false) as hidden,
            coalesce(read_only,false) as read_only,
            coalesce(in_standard_filter,false) as in_standard_filter,
            coalesce(collapsible,false) as collapsible
       from app_docfield_render
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      order by (tenant_id is null), idx`,
    [doctype, tenantId]
  );
  const seen = new Map<string, DocField>();
  for (const r of rows as DocField[]) seen.set(r.fieldname, r);
  return [...seen.values()].sort((a, b) => a.idx - b.idx);
}

// Desk behavior metadata, read from the behavior tables at runtime.
// The renderer never hard-codes a button, a link pill or a script rule.
export async function getActions(tenantId: string, doctype: string): Promise<DocAction[]> {
  const { rows } = await pool.query(
    `select label, button_group, action_type,
            target_doctype, coalesce(condition_expr,'') as condition_expr,
            coalesce(handler,'') as handler, coalesce(source_file,'') as source_file
       from app_docaction
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      order by button_group, label`,
    [doctype, tenantId]
  );
  return rows as DocAction[];
}

export async function getLinks(tenantId: string, doctype: string): Promise<DocLink[]> {
  const { rows } = await pool.query(
    `select link_doctype, coalesce(link_fieldname,'') as link_fieldname,
            coalesce(link_group,'Related') as link_group,
            coalesce(source,'') as source
       from app_doclink
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      order by link_group, link_doctype`,
    [doctype, tenantId]
  );
  return rows as DocLink[];
}

export async function getScripts(tenantId: string, doctype: string): Promise<DocScript[]> {
  const { rows } = await pool.query(
    `select trigger_field, trigger_event, trigger_type,
            coalesce(handler,'') as handler, coalesce(source_file,'') as source_file
       from app_docscript
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      order by trigger_type, trigger_event, trigger_field`,
    [doctype, tenantId]
  );
  return rows as DocScript[];
}

export async function getDocEvents(tenantId: string, doctype: string): Promise<DocEvent[]> {
  const { rows } = await pool.query(
    `select event, handler, coalesce(app,'') as app
       from app_docevent
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      order by event, handler`,
    [doctype, tenantId]
  );
  return rows as DocEvent[];
}

export async function getWorkspaces(tenantId: string): Promise<{ name: string; label: string; module: string; app: string; icon: string; is_hidden: boolean; parent_page: string; links: { idx: number; type: string; label: string; link_to: string; link_type: string; is_query_report: boolean; hidden: boolean }[] }[]> {
  const { rows: ws } = await pool.query(
    `select name, label, coalesce(module,'') as module, coalesce(app,'') as app,
            coalesce(icon,'') as icon, coalesce(is_hidden,false) as is_hidden,
            coalesce(parent_page,'') as parent_page
       from app_desk_workspace
      where tenant_id is null or tenant_id = $1
      order by name`,
    [tenantId]
  );
  const { rows: links } = await pool.query(
    `select workspace, idx, coalesce(type,'Link') as type,
            coalesce(label,'') as label, coalesce(link_to,'') as link_to,
            coalesce(link_type,'') as link_type,
            coalesce(is_query_report,false) as is_query_report,
            coalesce(hidden,false) as hidden
       from app_desk_workspace_link
      where tenant_id is null or tenant_id = $1
      order by workspace, idx`,
    [tenantId]
  );
  const byWs = new Map<string, typeof links>();
  for (const l of links) {
    const arr = byWs.get(l.workspace) ?? [];
    arr.push(l);
    byWs.set(l.workspace, arr);
  }
  return (ws as { name: string; label: string; module: string; app: string; icon: string; is_hidden: boolean; parent_page: string }[]).map((w) => ({
    name: w.name, label: w.label, module: w.module, app: w.app,
    icon: w.icon, is_hidden: w.is_hidden, parent_page: w.parent_page,
    links: (byWs.get(w.name) ?? []).map((l) => ({
      idx: l.idx, type: l.type, label: l.label, link_to: l.link_to,
      link_type: l.link_type, is_query_report: l.is_query_report, hidden: l.hidden,
    })),
  }));
}

export async function getDocTypeRow(
  tenantId: string,
  doctype: string
): Promise<DocTypeInfo | null> {
  const { rows } = await pool.query(
    `select name, module, coalesce(autoname,'') as autoname,
            coalesce(is_submittable,false) as is_submittable,
            coalesce(is_virtual,false) as is_virtual,
            coalesce(is_tree,false) as is_tree,
            coalesce(default_view,'') as default_view,
            coalesce(title_field,'') as title_field,
            coalesce(search_fields,'') as search_fields
       from app_doctype where name = $1 and (tenant_id is null or tenant_id = $2)
      order by (tenant_id is null) limit 1`,
    [doctype, tenantId]
  );
  if (rows.length === 0) return knownDocType(doctype);
  const r = rows[0] as DocTypeInfo & { table?: string };
  return { ...r, table: tableFor(doctype) ?? "" };
}

// Split a client payload into real columns vs custom_fields values, using
// app_docfield as the authority. Unknown keys are rejected, never stored.
export async function splitPayload(
  tenantId: string,
  doctype: string,
  payload: Record<string, unknown>
): Promise<{ columns: Record<string, unknown>; custom: Record<string, unknown> }> {
  const fields = await getFields(tenantId, doctype);
  const known = new Set(fields.map((f) => f.fieldname));
  const columns: Record<string, unknown> = {};
  const custom: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === "name" || k === "docstatus" || k === "tenant_id") continue;
    // A top-level custom_fields object merges into the jsonb bag as-is
    // (explicit caller-placed keys such as source links — not field values).
    if (k === "custom_fields" && v !== null && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(custom, v as Record<string, unknown>);
      continue;
    }
    if (!known.has(k)) {
      throw new Error(`Unknown field for ${doctype}: ${k}`);
    }
    const f = fields.find((x) => x.fieldname === k)!;
    if (LAYOUT_TYPES.has(f.fieldtype)) {
      // Layout rows (Tab/Section/Column Break, HTML, Button) are render
      // instructions, not data — a client may echo them; they are never
      // written to a column.
      continue;
    }
    if ((f as unknown as { storage?: string }).storage === "custom_fields") {
      custom[k] = v;
    } else if (f.fieldtype === "Table") {
      // Child rows are never a column; they are written to the child table.
      continue;
    } else {
      columns[k] = coerceValue(f, v);
    }
  }
  return { columns, custom };
}

export function coerceValue(f: DocField, v: unknown): unknown {
  if (v === null || v === undefined || v === "") return null;
  switch (f.fieldtype) {
    case "Currency": {
      // The API contract is integer CENTS for every money field (the
      // database stores bigint cents; the form converts dollars->cents
      // client-side before sending). A caller sending dollars would get
      // 100x — the field names (*_cents) and the form both say cents.
      const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.\-]/g, ""));
      if (!Number.isFinite(n)) throw new Error(`Bad money value for ${f.fieldname}`);
      return Math.round(n);
    }
    case "Int": {
      const n = Number(v);
      if (!Number.isInteger(n)) throw new Error(`Bad integer for ${f.fieldname}`);
      return n;
    }
    case "Float":
    case "Percent": {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`Bad number for ${f.fieldname}`);
      return n;
    }
    case "Check":
      return v === true || v === "true" || v === 1 || v === "1";
    case "Date":
    case "Datetime":
    case "Time":
    case "Data":
    case "Text":
    case "Select":
    case "Link":
    case "Dynamic Link":
    default:
      return v;
  }
}

// The standard columns every physical table carries.
export const STANDARD_COLUMNS = new Set([
  "name", "tenant_id", "docstatus", "owner", "creation", "modified",
  "modified_by", "idx", "custom_fields",
]);
