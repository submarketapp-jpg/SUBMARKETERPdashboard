// GET /api/lookup?doctype=<DocType>&q=<text> — async combobox source for
// Link / Dynamic Link fields. Searches the DocType's name + its text fields.
import { handler, parseQuery } from "@/lib/route";
import { getFields, knownDocType } from "@/lib/meta";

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
  const { rows } = await client.query(
    `select name${selectCols.length > 0 ? ", " + selectCols.map((c) => `"${c}"`).join(", ") : ""} from "${info.table}"
      where tenant_id = $1 and (${where}) order by modified desc limit 20`,
    [tenantId, ...textCols.map(() => `%${term}%`)]
  );
  return { doctype, rows };
});
