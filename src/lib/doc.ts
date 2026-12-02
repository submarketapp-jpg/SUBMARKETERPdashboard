// lib/doc.ts — generic document CRUD over the unified schema.
// Every DocType goes through this: the table name comes from the static map,
// the columns come from app_docfield at runtime, child rows live in the
// child DocType's own table (parent/parentfield/parenttype/idx), and money
// values are integer cents. No DocType is special-cased here; workflows
// live in lib/workflows.ts / lib/lifecycle.ts.
import { PoolClient } from "pg";
import { getFields, knownDocType, splitPayload, coerceValue, tableColumns } from "./meta";
import { nextName, resolveNamingSeries } from "./naming";

export type DocRow = Record<string, unknown> & {
  name: string;
  docstatus: number;
  custom_fields?: Record<string, unknown>;
};

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
export function qid(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export async function getDoc(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string
): Promise<DocRow | null> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const { rows } = await client.query(
    `select * from ${qid(info.table)} where tenant_id = $1 and name = $2`,
    [tenantId, name]
  );
  const row = rows[0] as DocRow | undefined;
  if (!row) return null;
  // Surface custom-field values (no physical column) as top-level fields.
  const cf = row.custom_fields;
  if (cf && typeof cf === "object" && Object.keys(cf).length) {
    const known = new Set((await getFields(tenantId, doctype)).map((f) => f.fieldname));
    for (const [k, v] of Object.entries(cf)) if (known.has(k) && !(k in row)) (row as Record<string, unknown>)[k] = v;
  }
  return row;
}

export async function getChildRows(
  client: PoolClient,
  tenantId: string,
  parentDoctype: string,
  parentName: string,
  fieldname: string
): Promise<Record<string, unknown>[]> {
  const fields = await getFields(tenantId, parentDoctype);
  const f = fields.find((x) => x.fieldname === fieldname && x.fieldtype === "Table");
  if (!f) return [];
  const child = knownDocType(f.options);
  if (!child) return [];
  const { rows } = await client.query(
    `select * from ${qid(child.table)}
      where tenant_id = $1 and parent = $2 and parentfield = $3 and parenttype = $4
      order by idx`,
    [tenantId, parentName, fieldname, parentDoctype]
  );
  return rows as Record<string, unknown>[];
}

export async function listDocs(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  opts: {
    filters?: Record<string, string>;
    sort?: string;
    dir?: "asc" | "desc";
    limit?: number;
    offset?: number;
    search?: string;
  } = {}
): Promise<{ rows: DocRow[]; total: number }> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const fields = await getFields(tenantId, doctype);
  const byName = new Map(fields.map((f) => [f.fieldname, f]));
  const physical = await tableColumns(info.table);
  // Custom fields (no physical column) live in custom_fields jsonb.
  const col = (k: string) => (physical.size === 0 || physical.has(k) ? qid(k) : `(custom_fields->>${lit(k)})`);
  const where: string[] = ["tenant_id = $1"];
  const params: unknown[] = [tenantId];
  let n = 1;
  for (const [k, v] of Object.entries(opts.filters ?? {})) {
    if (!byName.has(k) && k !== "docstatus" && k !== "name") continue;
    n++;
    if (k === "docstatus" || k === "name") {
      where.push(`${qid(k)} = $${n}`);
    } else if (physical.size === 0 || physical.has(k)) {
      where.push(`${qid(k)} = $${n}`);
    } else {
      where.push(`${col(k)} = $${n}::text`);
    }
    params.push(v);
  }
  if (opts.search) {
    n++;
    const textCols = fields
      .filter((f) => ["Data", "Small Text", "Text"].includes(f.fieldtype))
      .slice(0, 5)
      .map((f) => `${col(f.fieldname)} ilike $${n}`);
    if (textCols.length > 0) {
      where.push(`(${textCols.join(" or ")})`);
      params.push(`%${opts.search}%`);
    }
  }
  const sortCol =
    opts.sort && (byName.has(opts.sort) || ["name", "modified", "creation"].includes(opts.sort))
      ? opts.sort
      : "modified";
  const dir = opts.dir === "asc" ? "asc" : "desc";
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const whereSql = where.join(" and ");
  const total = await client.query(
    `select count(*)::int as c from ${qid(info.table)} where ${whereSql}`,
    params
  );
  const { rows } = await client.query(
    `select * from ${qid(info.table)} where ${whereSql}
     order by ${col(sortCol)} ${dir} limit $${n + 1} offset $${n + 2}`,
    [...params, limit, offset]
  );
  for (const r of rows) {
    const cf = r.custom_fields;
    if (cf && typeof cf === "object") for (const [k, v] of Object.entries(cf)) if (byName.has(k) && !(k in r)) r[k] = v;
  }
  return { rows: rows as DocRow[], total: total.rows[0].c as number };
}

export async function insertDoc(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  payload: Record<string, unknown>,
  opts: { owner?: string; name?: string } = {}
): Promise<DocRow> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  if (info.is_virtual) {
    throw new Error(
      `${doctype} is a virtual DocType (is_virtual=1): its rows are computed by its controller, not stored. Use its controller view.`
    );
  }
  const { columns, custom } = await splitPayload(tenantId, doctype, payload);
  const fields = await getFields(tenantId, doctype);
  // Required-field check with a clear error (instead of a raw Postgres
  // NOT NULL violation): every reqd scalar field must have a value after
  // the payload is merged. Table fields are checked for presence only.
  for (const f of fields) {
    if (!f.reqd) continue;
    // naming_series is resolvable for naming_series: autonames (stored row
    // or the field's first option) — it is filled below, not required here.
    if (f.fieldname === "naming_series" && info.autoname.startsWith("naming_series")) continue;
    if (f.fieldtype === "Table") {
      const rows = payload[f.fieldname];
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error(`Missing required field '${f.label}' (${f.fieldname}) for ${doctype}: at least one row is required`);
      }
      continue;
    }
    const v = columns[f.fieldname] ?? custom[f.fieldname];
    if (v === null || v === undefined || v === "") {
      throw new Error(`Missing required field '${f.label}' (${f.fieldname}) for ${doctype}`);
    }
  }
  const name =
    opts.name ??
    (typeof payload.name === "string" && payload.name.trim()
      ? (payload.name as string)
      : await nextName(client, tenantId, doctype, info.autoname, payload));
  const all: Record<string, unknown> = {
    name,
    tenant_id: tenantId,
    docstatus: 0,
    owner: opts.owner ?? "system",
    idx: 0,
    custom_fields: custom,
    ...columns,
  };
  // naming_series: autoname DocTypes carry the series on the document
  // (NOT NULL column) — fill it from the resolved series when the client
  // did not supply it.
  if (info.autoname.startsWith("naming_series") && fields.some((f) => f.fieldname === "naming_series") && !all.naming_series) {
    all.naming_series = await resolveNamingSeries(client, tenantId, doctype, payload);
  }
  const cols = Object.keys(all);
  const vals = cols.map((_, i) => `$${i + 1}`);
  const { rows } = await client.query(
    `insert into ${qid(info.table)} (${cols.map(qid).join(", ")})
     values (${vals.join(", ")}) returning *`,
    cols.map((c) => all[c])
  );
  const doc = rows[0] as DocRow;
  // Child rows (Table fields) go to the child DocType's own table.
  for (const f of fields) {
    if (f.fieldtype !== "Table") continue;
    const childRows = payload[f.fieldname];
    if (!Array.isArray(childRows)) continue;
    const child = knownDocType(f.options);
    if (!child) throw new Error(`Unknown child DocType: ${f.options}`);
    for (let i = 0; i < childRows.length; i++) {
      await insertChildRow(client, tenantId, child.table, {
        ...childRows[i],
        parent: name,
        parentfield: f.fieldname,
        parenttype: doctype,
        idx: i,
      });
    }
  }
  return doc;
}

export async function insertChildRow(
  client: PoolClient,
  tenantId: string,
  childTable: string,
  row: Record<string, unknown>
): Promise<void> {
  const clean: Record<string, unknown> = { tenant_id: tenantId };
  for (const [k, v] of Object.entries(row)) {
    if (k === "tenant_id") continue;
    clean[k] = v;
  }
  // Child rows get a generated name when the child DocType has no naming rule.
  if (!clean.name) {
    clean.name = `${childTable}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  }
  if (clean.docstatus === undefined) clean.docstatus = 0;
  if (clean.idx === undefined) clean.idx = 0;
  // Drop keys the child table does not have (defensive: child payloads may
  // carry UI-only keys). The column list comes from information_schema.
  const { rows: existing } = await client.query(
    `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`,
    [childTable]
  );
  const have = new Set(existing.map((r) => r.column_name as string));
  // Frappe controllers compute base_* amounts from the transaction amounts
  // at conversion_rate 1. The generic grid does the same default: a missing
  // base_<x> column takes the value of <x> (base currency = transaction
  // currency unless the document sets a conversion rate).
  for (const col of [...have]) {
    const m = /^base_(.+)$/.exec(col);
    if (m && clean[col] === undefined && clean[m[1]] !== undefined) {
      clean[col] = clean[m[1]];
    }
  }
  // Frappe controllers fetch item_name from the linked Item when a line
  // carries only item_code. Same here: look it up (tenant-scoped).
  if (clean.item_code && clean.item_name === undefined && have.has("item_name")) {
    const { rows: itemRows } = await client.query(
      `select item_name from item where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, String(clean.item_code)]
    );
    if (itemRows.length > 0) clean.item_name = itemRows[0].item_name as string;
  }
  // Same for uom: a line with only item_code takes the Item's stock_uom.
  if (clean.item_code && clean.uom === undefined && have.has("uom")) {
    const { rows: itemRows } = await client.query(
      `select stock_uom from item where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, String(clean.item_code)]
    );
    if (itemRows.length > 0 && itemRows[0].stock_uom) clean.uom = itemRows[0].stock_uom as string;
  }
  // Frappe controller defaults on item lines: conversion_factor is 1 when
  // the line UOM matches the stock UOM; stock_uom comes from the Item;
  // stock_qty = qty x conversion_factor.
  if (clean.conversion_factor === undefined && have.has("conversion_factor")) {
    clean.conversion_factor = 1;
  }
  if (clean.item_code && clean.stock_uom === undefined && have.has("stock_uom")) {
    const { rows: itemRows } = await client.query(
      `select stock_uom from item where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, String(clean.item_code)]
    );
    if (itemRows.length > 0 && itemRows[0].stock_uom) clean.stock_uom = itemRows[0].stock_uom as string;
  }
  if (clean.stock_qty === undefined && have.has("stock_qty") && clean.qty !== undefined) {
    clean.stock_qty = Number(clean.qty) * Number(clean.conversion_factor ?? 1);
  }
  // Tracking quantities default to 0 in Frappe's framework (ordered_qty,
  // delivered_qty, ...). Any other missing NOT NULL numeric is 0 too,
  // EXCEPT the meaningful money/quantity fields (qty, rate, amount,
  // base_rate, base_amount) — those fail clearly when missing instead of
  // silently becoming 0.
  const { rows: colMeta } = await client.query(
    `select column_name, data_type from information_schema.columns
      where table_schema = 'public' and table_name = $1 and is_nullable = 'NO'`,
    [childTable]
  );
  const MEANINGFUL = new Set(["qty", "rate", "amount", "base_rate", "base_amount"]);
  for (const cm of colMeta) {
    const cname = cm.column_name as string;
    const dtype = cm.data_type as string;
    if (clean[cname] !== undefined) continue;
    if (MEANINGFUL.has(cname)) continue;
    if (["numeric", "integer", "bigint", "smallint", "double precision", "real"].includes(dtype)) {
      clean[cname] = 0;
    }
  }
  // Income/cost accounts on invoice lines resolve like Frappe: the Item's
  // defaults for the parent document's company, else the company's default
  // income account / cost center. The parent company comes from the parent
  // document itself.
  if (clean.item_code && (have.has("income_account") || have.has("cost_center"))) {
    let company: string | null = null;
    const parentInfo = knownDocType(String(row.parenttype ?? ""));
    if (parentInfo && row.parent) {
      const { rows: prow } = await client.query(
        `select company from "${parentInfo.table}" where tenant_id = $1 and name = $2 limit 1`,
        [tenantId, String(row.parent)]
      );
      company = (prow[0]?.company as string) ?? null;
    }
    if (clean.income_account === undefined && have.has("income_account")) {
      let acct: string | null = null;
      if (company) {
        const { rows: drows } = await client.query(
          `select income_account from item_default where tenant_id = $1 and parent = $2 and company = $3 limit 1`,
          [tenantId, String(clean.item_code), company]
        );
        acct = (drows[0]?.income_account as string) ?? null;
      }
      if (!acct && company) {
        const { rows: crows } = await client.query(
          `select default_income_account from company where tenant_id = $1 and name = $2 limit 1`,
          [tenantId, company]
        );
        acct = (crows[0]?.default_income_account as string) ?? null;
      }
      if (acct) clean.income_account = acct;
    }
    if (clean.cost_center === undefined && have.has("cost_center")) {
      let cc: string | null = null;
      if (company) {
        const { rows: drows } = await client.query(
          `select selling_cost_center from item_default where tenant_id = $1 and parent = $2 and company = $3 limit 1`,
          [tenantId, String(clean.item_code), company]
        );
        cc = (drows[0]?.selling_cost_center as string) ?? null;
      }
      if (!cc && company) {
        const { rows: crows } = await client.query(
          `select cost_center from company where tenant_id = $1 and name = $2 limit 1`,
          [tenantId, company]
        );
        cc = (crows[0]?.cost_center as string) ?? null;
      }
      if (cc) clean.cost_center = cc;
    }
  }
  // NOTE: cols is computed AFTER the defaults above, so the filled columns
  // are included in the insert.
  const cols = Object.keys(clean);
  const kept = cols.filter((c) => have.has(c) || c === "data");
  // Unknown keys go into the child's data jsonb (full payload preserved).
  const extra: Record<string, unknown> = {};
  for (const c of cols) if (!have.has(c) && c !== "data") extra[c] = clean[c];
  if (Object.keys(extra).length > 0 && have.has("data")) {
    clean.data = { ...((clean.data as Record<string, unknown>) ?? {}), ...extra };
    if (!kept.includes("data")) kept.push("data");
  }
  const vals = kept.map((_, i) => `$${i + 1}`);
  await client.query(
    `insert into ${qid(childTable)} (${kept.map(qid).join(", ")}) values (${vals.join(", ")})`,
    kept.map((c) => clean[c])
  );
}

export async function updateDoc(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string,
  payload: Record<string, unknown>
): Promise<DocRow> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const existing = await getDoc(client, tenantId, doctype, name);
  if (!existing) throw new Error(`${doctype} ${name} not found`);
  if (existing.docstatus !== 0) {
    throw new Error(
      `Cannot edit ${doctype} ${name}: it is ${existing.docstatus === 1 ? "submitted" : "cancelled"}. Cancel it first.`
    );
  }
  const { columns, custom } = await splitPayload(tenantId, doctype, payload);
  const mergedCustom = { ...((existing.custom_fields as Record<string, unknown>) ?? {}), ...custom };
  const sets: string[] = ["modified = now()"];
  const params: unknown[] = [];
  let n = 0;
  for (const [k, v] of Object.entries(columns)) {
    n++;
    sets.push(`${qid(k)} = $${n}`);
    params.push(v);
  }
  n++;
  sets.push(`custom_fields = $${n}`);
  params.push(JSON.stringify(mergedCustom));
  n++;
  params.push(tenantId);
  n++;
  params.push(name);
  const { rows } = await client.query(
    `update ${qid(info.table)} set ${sets.join(", ")} where tenant_id = $${n - 1} and name = $${n} returning *`,
    params
  );
  // Child rows: replace the grid for each Table field present in the payload.
  const fields = await getFields(tenantId, doctype);
  for (const f of fields) {
    if (f.fieldtype !== "Table") continue;
    const childRows = payload[f.fieldname];
    if (!Array.isArray(childRows)) continue;
    const child = knownDocType(f.options);
    if (!child) throw new Error(`Unknown child DocType: ${f.options}`);
    await client.query(
      `delete from ${qid(child.table)} where tenant_id = $1 and parent = $2 and parentfield = $3 and parenttype = $4`,
      [tenantId, name, f.fieldname, doctype]
    );
    for (let i = 0; i < childRows.length; i++) {
      await insertChildRow(client, tenantId, child.table, {
        ...childRows[i],
        parent: name,
        parentfield: f.fieldname,
        parenttype: doctype,
        idx: i,
      });
    }
  }
  return rows[0] as DocRow;
}

export async function deleteDoc(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string
): Promise<void> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const existing = await getDoc(client, tenantId, doctype, name);
  if (!existing) throw new Error(`${doctype} ${name} not found`);
  if (existing.docstatus !== 0) {
    throw new Error(
      `Cannot delete ${doctype} ${name}: it is ${existing.docstatus === 1 ? "submitted" : "cancelled"}. Cancel it first.`
    );
  }
  await client.query(`delete from ${qid(info.table)} where tenant_id = $1 and name = $2`, [
    tenantId,
    name,
  ]);
}

export async function audit(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string,
  action: string,
  changes: Record<string, unknown>,
  actor = "system"
): Promise<void> {
  await client.query(
    `insert into app_audit (tenant_id, doctype, name, action, actor, changes) values ($1,$2,$3,$4,$5,$6)`,
    [tenantId, doctype, name, action, actor, JSON.stringify(changes)]
  );
}

// Coerce a stored row for the API: cents stay cents; the client divides by 100.
export function publicDoc(doc: DocRow): DocRow {
  return doc;
}

export { coerceValue };
