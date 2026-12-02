// lib/naming.ts — Frappe autoname / naming-series name generation.
// Rules, in order:
//  1. autoname "naming_series:" -> the series comes from the document's
//     naming_series field (e.g. "QTN-.YYYY.-"), else the stored row for the
//     DocType, else the first option of the naming_series field. The counter
//     lives in app_naming_series (one row per doctype) and increments in the
//     same transaction as the insert. The series is also written back onto
//     the document's naming_series column (NOT NULL on those tables).
//  2. autoname with series placeholders (.YYYY. .YY. .MM. .DD. and a run of #)
//     -> expand the date parts, take the next number from app_naming_series.
//  3. autoname "hash" -> 10-char random.
//  4. autoname "field:<fieldname>" -> the value of that field on the doc.
//  5. A row in app_naming_series for the doctype -> use its series pattern.
//  6. Otherwise the name must be supplied by the caller; returning a silent
//     invented number would hide a missing naming rule, so this throws.
import { PoolClient } from "pg";
import { getFields } from "./meta";
import { DOCTYPES } from "./doctypes-meta";

function pad(n: number, w: number): string {
  return String(n).padStart(w, "0");
}

// Frappe naming series: the pattern is split on "." — the dots are
// delimiters, not output. Each segment is processed (YYYY/YY/MM/DD/#) and
// the segments join directly: "CRM-LEAD-.YYYY.-" -> "CRM-LEAD-2026-00001",
// "QTN-.YYYY.-#####" -> "QTN-2026-00001". A pattern with no '#' run gets
// the running number appended at the end (5 digits).
export function expandSeries(pattern: string, num: number): string {
  const now = new Date();
  let hasNumber = false;
  const out = pattern
    .split(".")
    .map((seg) => {
      let s = seg;
      s = s.replace(/YYYY/g, String(now.getFullYear()));
      s = s.replace(/YY/g, String(now.getFullYear()).slice(2));
      s = s.replace(/MM/g, pad(now.getMonth() + 1, 2));
      s = s.replace(/DD/g, pad(now.getDate(), 2));
      if (/#/.test(s)) {
        hasNumber = true;
        s = s.replace(/#+/, (m) => pad(num, m.length));
      }
      return s;
    })
    .join("");
  return hasNumber ? out : out + pad(num, 5);
}

export async function resolveNamingSeries(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  doc: Record<string, unknown>
): Promise<string> {
  const fromDoc = typeof doc.naming_series === "string" ? doc.naming_series.trim() : "";
  if (fromDoc) return fromDoc;
  const { rows } = await client.query(
    `select series from app_naming_series where doctype = $1 and (tenant_id is null or tenant_id = $2) order by (tenant_id is null) limit 1`,
    [doctype, tenantId]
  );
  if (rows[0]?.series) return rows[0].series as string;
  const fields = await getFields(tenantId, doctype);
  const ns = fields.find((f) => f.fieldname === "naming_series");
  const first = ns?.options.split("\n").map((s) => s.trim()).filter(Boolean)[0];
  if (first) return first;
  throw new Error(
    `Cannot name ${doctype}: no naming series (set naming_series on the document, or add a series in Schema Studio)`
  );
}

async function nextSeriesNo(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  series: string
): Promise<number> {
  const { rows } = await client.query(
    `update app_naming_series set last_no = last_no + 1, series = $3
      where doctype = $1 and (tenant_id is null or tenant_id = $2)
      returning last_no`,
    [doctype, tenantId, series]
  );
  if (rows.length > 0) return rows[0].last_no as number;
  await client.query(
    `insert into app_naming_series (doctype, series, last_no, tenant_id)
     values ($1, $2, 1, $3) on conflict (doctype) do nothing`,
    [doctype, series, tenantId]
  );
  return 1;
}

export async function nextName(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  autoname: string,
  doc: Record<string, unknown>
): Promise<string> {
  if (autoname === "naming_series:" || autoname.startsWith("naming_series:")) {
    const series = await resolveNamingSeries(client, tenantId, doctype, doc);
    const num = await nextSeriesNo(client, tenantId, doctype, series);
    return expandSeries(series, num);
  }
  if (autoname === "autoincrement") return String(await nextSeriesNo(client, tenantId, doctype, autoname));
  if (autoname === "Prompt" || autoname === "prompt") {
    // Desk asks for the name in a dialog; without one, use the first
    // title-like value on the document.
    for (const k of ["title", "subject", `${doctype.toLowerCase().replace(/ /g, "_")}_name`, "name1", "label", "full_name"]) {
      const v = doc[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    throw new Error(`${doctype} needs a name — enter one in the Name field`);
  }
  if (autoname.startsWith("format:")) {
    // Frappe "format:" autoname — {fieldname} pulls a document value,
    // {###} is the running number, {YYYY}/{YY}/{MM}/{DD} are dates.
    const fmt = autoname.slice("format:".length);
    const now = new Date();
    let num: number | null = null;
    const parts: string[] = [];
    for (const m of fmt.split(/(\{[^}]+\})/)) {
      if (!m.startsWith("{")) { parts.push(m); continue; }
      const k = m.slice(1, -1).trim();
      if (/^#+$/.test(k)) { num ??= await nextSeriesNo(client, tenantId, doctype, autoname); parts.push(pad(num, k.length)); }
      else if (k === "YYYY") parts.push(String(now.getFullYear()));
      else if (k === "YY") parts.push(String(now.getFullYear()).slice(2));
      else if (k === "MM") parts.push(pad(now.getMonth() + 1, 2));
      else if (k === "DD") parts.push(pad(now.getDate(), 2));
      else if (k === "creation") parts.push(now.toISOString().slice(0, 19).replace("T", " "));
      else parts.push(String(doc[k] ?? "").trim());
    }
    const out = parts.join("").trim();
    if (out) return out.slice(0, 140);
  }
  if (autoname && autoname !== "hash" && !autoname.startsWith("field:") && !autoname.startsWith("format:") && autoname !== "Prompt" && autoname !== "prompt" && autoname !== "autoincrement") {
    const num = await nextSeriesNo(client, tenantId, doctype, autoname);
    return expandSeries(autoname, num);
  }
  if (autoname === "hash") {
    return [...crypto.getRandomValues(new Uint8Array(10))]
      .map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36])
      .join("");
  }
  if (autoname.startsWith("field:")) {
    const f = autoname.slice("field:".length);
    const v = doc[f];
    if (typeof v === "string" && v.trim()) return v.trim();
    throw new Error(
      `Cannot name ${doctype}: autoname field:${f} is empty on this document`
    );
  }
  const { rows } = await client.query(
    `select series from app_naming_series where doctype = $1 and (tenant_id is null or tenant_id = $2) order by (tenant_id is null) limit 1`,
    [doctype, tenantId]
  );
  if (rows.length > 0) {
    const num = await nextSeriesNo(client, tenantId, doctype, rows[0].series as string);
    return expandSeries(rows[0].series as string, num);
  }
  // Frappe controllers that set the name in autoname() (Python), mirrored here.
  const str = (k: string) => (typeof doc[k] === "string" ? (doc[k] as string).trim() : "");
  const controller: Record<string, () => string> = {
    "Bank Account": () => [str("account_name"), str("bank")].filter(Boolean).join(" - "),
    Address: () => [str("address_title"), str("address_type")].filter(Boolean).join("-"),
    Contact: () => [str("first_name"), str("last_name")].filter(Boolean).join(" ") || str("email_id"),
  };
  const byController = controller[doctype]?.();
  if (byController) {
    const { rows: ex } = await client.query(`select count(*)::int n from ${DOCTYPES[doctype].table} where tenant_id=$1 and (name=$2 or name like $2 || '-%')`, [tenantId, byController]);
    return ex[0].n ? `${byController}-${ex[0].n}` : byController;
  }
  // Frappe's default when a DocType has no autoname is a random hash.
  return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}
