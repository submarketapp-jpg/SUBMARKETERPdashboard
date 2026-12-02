// POST /api/studio/field — insert one app_docfield row (tenant-scoped).
// Validates the fieldname, the DocType, and — for Link/Table/Select — the
// options. The renderer picks it up immediately; no migration, no deploy.
import { handler, readJson } from "@/lib/route";
import { knownDocType } from "@/lib/meta";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const doctype = String(body.doctype ?? "");
  const fieldname = String(body.fieldname ?? "");
  const label = String(body.label ?? fieldname);
  const fieldtype = String(body.fieldtype ?? "");
  const options = String(body.options ?? "");
  const inListView = Boolean(body.in_list_view);

  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  if (!/^[a-z][a-z0-9_]*$/.test(fieldname)) {
    throw new Error("fieldname must be lowercase snake_case (e.g. hoa_monthly_cents)");
  }
  const allowed = new Set([
    "Data", "Small Text", "Text", "Long Text", "Int", "Float", "Currency",
    "Percent", "Check", "Date", "Datetime", "Select", "Link", "Dynamic Link", "Table",
  ]);
  if (!allowed.has(fieldtype)) throw new Error(`Unsupported fieldtype: ${fieldtype}`);
  if ((fieldtype === "Link" || fieldtype === "Table") && !knownDocType(options)) {
    throw new Error(`${fieldtype} options must name an existing DocType — "${options}" is not one`);
  }
  if (fieldtype === "Select" && !options.trim()) {
    throw new Error("Select needs options (one per line)");
  }
  // Next idx after the existing fields for this DocType (tenant rows first).
  const { rows: idxRows } = await client.query(
    `select coalesce(max(idx), -1) + 1 as next_idx from app_docfield
      where doctype = $1 and (tenant_id = $2 or tenant_id is null)`,
    [doctype, tenantId]
  );
  const nextIdx = Number(idxRows[0]?.next_idx ?? 0);
  // Storage: column-backed when the physical column exists, else dynamic
  // (custom_fields jsonb). The generator seeded REI fields either way.
  const { rows: colRows } = await client.query(
    `select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = $2`,
    [info.table, fieldname]
  );
  const storage = colRows.length > 0 ? "column" : "custom_fields";
  const { rows } = await client.query(
    `insert into app_docfield (tenant_id, doctype, fieldname, label, fieldtype, options, reqd, in_list_view, idx, storage)
     values ($1, $2, $3, $4, $5, $6, false, $7, $8, $9)
     on conflict (tenant_id, doctype, fieldname) do update
       set label = excluded.label, fieldtype = excluded.fieldtype, options = excluded.options,
           in_list_view = excluded.in_list_view, storage = excluded.storage
     returning *`,
    [tenantId, doctype, fieldname, label, fieldtype, options, inListView, nextIdx, storage]
  );
  return { field: rows[0], storage, note: storage === "custom_fields" ? "Stored in custom_fields jsonb (no physical column). Add a column via migration to promote it." : "Stored in the physical column." };
});
