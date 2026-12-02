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

let SLUGS: Map<string, string> | null = null;
/** Accepts a DocType name ("Sales Invoice") or its URL slug ("sales-invoice"). */
export function resolveDocType(nameOrSlug: string): string | null {
  if (DOCTYPES[nameOrSlug]) return nameOrSlug;
  if (!SLUGS) {
    SLUGS = new Map();
    for (const n of Object.keys(DOCTYPES)) SLUGS.set(n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), n);
  }
  return SLUGS.get(nameOrSlug.toLowerCase()) ?? null;
}

export function knownDocType(nameOrSlug: string): DocTypeInfo | null {
  const name = resolveDocType(nameOrSlug);
  if (!name) return null;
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
const COMPUTED_KEYS = new Set([
  "total_qty", "total", "base_total", "net_total", "base_net_total", "discount_amount", "base_discount_amount",
  "total_taxes_and_charges", "base_total_taxes_and_charges", "grand_total", "base_grand_total", "rounded_total",
  "base_rounded_total", "rounding_adjustment", "base_rounding_adjustment", "in_words", "paid_amount", "base_paid_amount",
  "outstanding_amount", "taxes_and_charges_added", "taxes_and_charges_deducted", "total_allocated_amount",
  "unallocated_amount", "total_debit", "total_credit", "difference", "modified_by", "creation", "modified", "owner", "idx",
]);

// Physical columns per table (information_schema, cached per process). A
// docfield with no physical column (Desk "custom field" added via
// app_docfield) is stored in the row's custom_fields jsonb, exactly like
// Frappe's Custom Field writes into tabCustom-field-backed columns.
const colCache = new Map<string, Promise<Set<string>>>();
export function tableColumns(table: string): Promise<Set<string>> {
  if (!colCache.has(table)) {
    colCache.set(table, pool.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = current_schema() and table_name = $1`, [table])
      .then((r) => new Set(r.rows.map((x) => x.column_name)))
      .catch((e) => { colCache.delete(table); throw e; }));
  }
  return colCache.get(table)!;
}
// Postgres array columns (text[] etc.) per table — MultiSelect values bound
// to them must be sent as JS arrays, not JSON strings.
const arrCache = new Map<string, Promise<Set<string>>>();
export function arrayColumns(table: string): Promise<Set<string>> {
  if (!arrCache.has(table)) {
    arrCache.set(table, pool.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = current_schema() and table_name = $1 and data_type = 'ARRAY'`, [table])
      .then((r) => new Set(r.rows.map((x) => x.column_name)))
      .catch((e) => { arrCache.delete(table); throw e; }));
  }
  return arrCache.get(table)!;
}

export async function splitPayload(
  tenantId: string,
  doctype: string,
  payload: Record<string, unknown>
): Promise<{ columns: Record<string, unknown>; custom: Record<string, unknown> }> {
  const fields = await getFields(tenantId, doctype);
  const known = new Set(fields.map((f) => f.fieldname));
  const table = tableFor(doctype);
  const physical = table ? await tableColumns(table) : null;
  const arrays = table ? await arrayColumns(table) : new Set<string>();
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
      // Values computed server-side (totals/set_missing_values) for fields
      // this DocType does not define are simply not stored.
      if (COMPUTED_KEYS.has(k) || k.startsWith("_")) continue;
      throw new Error(`Unknown field for ${doctype}: ${k}`);
    }
    const f = fields.find((x) => x.fieldname === k)!;
    if (LAYOUT_TYPES.has(f.fieldtype)) {
      // Layout rows (Tab/Section/Column Break, HTML, Button) are render
      // instructions, not data — a client may echo them; they are never
      // written to a column.
      continue;
    }
    if ((f as unknown as { storage?: string }).storage === "custom_fields" || (physical && physical.size > 0 && !physical.has(k) && f.fieldtype !== "Table" && f.fieldtype !== "Table MultiSelect")) {
      custom[k] = v;
    } else if (f.fieldtype === "Table") {
      // Child rows are never a column; they are written to the child table.
      continue;
    } else if (arrays.has(k)) {
      let a: unknown = v;
      if (typeof a === "string") { try { a = a.trim().startsWith("[") ? JSON.parse(a) : a.split(/[\n,]/).map((x) => x.trim()).filter(Boolean); } catch { a = [a]; } }
      columns[k] = a == null || a === "" ? null : Array.isArray(a) ? a.map(String) : [String(a)];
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
      // Arrays/objects (Table MultiSelect, JSON, MultiSelectList) go to jsonb
      // columns; node-pg would otherwise send a Postgres array literal.
      if (typeof v === "object" && !(v instanceof Date)) return JSON.stringify(v);
      return v;
  }
}

// The standard columns every physical table carries.
export const STANDARD_COLUMNS = new Set([
  "name", "tenant_id", "docstatus", "owner", "creation", "modified",
  "modified_by", "idx", "custom_fields",
]);

/** Frappe new-doc defaults: fill DocField.default_value for missing values
 * (Today/Now resolved; eval:/session defaults skipped), recursing into
 * child Table rows. Mirrors frappe.model.create_new / set_default_values. */
export async function applyDefaults(tenantId: string, doctype: string, doc: Record<string, unknown>, depth = 0): Promise<void> {
  const fields = await getFields(tenantId, doctype);
  const today = new Date().toISOString().slice(0, 10);
  for (const f of fields) {
    if (f.fieldtype === "Table") {
      const rows = doc[f.fieldname];
      if (Array.isArray(rows) && depth < 2) for (const r of rows) if (r && typeof r === "object") await applyDefaults(tenantId, f.options, r as Record<string, unknown>, depth + 1);
      continue;
    }
    if (LAYOUT_TYPES.has(f.fieldtype)) continue;
    const cur = doc[f.fieldname];
    if (cur !== undefined && cur !== null && cur !== "") continue;
    const dv = (f.default_value ?? "").trim();
    if (!dv) {
      if (f.fieldname === "naming_series" && f.options) doc.naming_series = f.options.split("\n")[0];
      continue;
    }
    if (dv.startsWith("eval:") || dv.startsWith(":") || dv === "__user") continue;
    if (/^(today|now)$/i.test(dv)) {
      const iso = new Date().toISOString();
      doc[f.fieldname] = f.fieldtype === "Time" ? iso.slice(11, 19) : f.fieldtype === "Date" ? today : iso;
    }
    else if (["Int", "Float", "Currency", "Percent", "Check"].includes(f.fieldtype)) { const n = Number(dv); if (Number.isFinite(n)) doc[f.fieldname] = n; }
    else if (f.fieldtype === "Select" && f.options && !f.options.split("\n").includes(dv)) continue;
    else doc[f.fieldname] = dv;
  }
}
