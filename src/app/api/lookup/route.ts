// GET /api/lookup?doctype=<DocType>&q=<text> — async combobox source for
// Link / Dynamic Link fields. Searches the DocType's name + its text fields.
import { handler, parseQuery } from "@/lib/route";
import { getFields, knownDocType } from "@/lib/meta";
import { REFERENCE_TENANT, SHARED_REFERENCE_TABLES } from "@/lib/reference";

export const GET = handler(async (client, tenantId, req) => {
  const q = parseQuery(req);
  const doctype = q.get("doctype") ?? "";
  const term = q.get("q") ?? "";
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  if (info.is_virtual) throw new Error(`${doctype} is a virtual DocType — no rows to look up`);
  const fields = await getFields(tenantId, doctype);
  const textCols = ["name", ...fields.filter((f) => ["Data", "Small Text"].includes(f.fieldtype)).slice(0, 4).map((f) => f.fieldname)];
  const where = textCols.map((c, i) => `"${c}" ilike $${i + 2}`).join(" or ");
  const selectCols = textCols.slice(1);
  // Extra exact filters: ?f_is_group=0&f_company=X (only real columns).
  const known = new Set(["name", ...fields.map((f) => f.fieldname)]);
  const extra: string[] = [];
  const extraVals: unknown[] = [];
  for (const [k, v] of q.entries()) {
    if (!k.startsWith("f_")) continue;
    const col = k.slice(2);
    if (!known.has(col) || !/^[a-z0-9_]+$/.test(col)) continue;
    extraVals.push(v === "0" ? "0" : v);
    extra.push(v === "0" ? `coalesce("${col}"::text,'0') in ('0','false')` : `"${col}"::text = $${textCols.length + 1 + extraVals.length}`);
    if (v === "0") extraVals.pop();
  }
  const { rows } = await client.query(
    `select name${selectCols.length > 0 ? ", " + selectCols.map((c) => `"${c}"`).join(", ") : ""} from "${info.table}"
      where ${SHARED_REFERENCE_TABLES.has(info.table) ? `tenant_id in ($1, '${REFERENCE_TENANT}')` : "tenant_id = $1"} and (${where})${extra.length ? " and " + extra.join(" and ") : ""} order by modified desc limit 20`,
    [tenantId, ...textCols.map(() => `%${term}%`), ...extraVals]
  );
  return { doctype, rows };
});
