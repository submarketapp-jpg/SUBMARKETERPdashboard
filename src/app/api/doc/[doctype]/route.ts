// /api/doc/[doctype] — generic list + create for every DocType.
// List: ?q= search, ?docstatus=, ?sort=, ?dir=, ?limit=, ?offset=, plus any
// fieldname as an exact filter. Create: payload is split into real columns
// vs custom_fields by app_docfield; the name comes from app_naming_series;
// child rows go to the child DocType's table. All inside one transaction.
import { handler, parseQuery, readJson } from "@/lib/route";
import { listDocs, insertDoc, audit } from "@/lib/doc";
import { knownDocType } from "@/lib/meta";

export const GET = handler(async (client, tenantId, req, params) => {
  const doctype = decodeURIComponent(params.doctype);
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  if (info.is_virtual) {
    throw new Error(
      `${doctype} is a virtual DocType (is_virtual=1): rows are computed by its controller, not stored. Open its controller view instead.`
    );
  }
  const q = parseQuery(req);
  const filters: Record<string, string> = {};
  for (const [k, v] of q.entries()) {
    if (["q", "sort", "dir", "limit", "offset"].includes(k)) continue;
    filters[k] = v;
  }
  const { rows, total } = await listDocs(client, tenantId, doctype, {
    filters,
    search: q.get("q") ?? undefined,
    sort: q.get("sort") ?? undefined,
    dir: (q.get("dir") as "asc" | "desc") ?? undefined,
    limit: q.get("limit") ? Number(q.get("limit")) : undefined,
    offset: q.get("offset") ? Number(q.get("offset")) : undefined,
  });
  return { doctype, rows, total, limit: Number(q.get("limit") ?? 50), offset: Number(q.get("offset") ?? 0) };
});

export const POST = handler(async (client, tenantId, req, params) => {
  const doctype = decodeURIComponent(params.doctype);
  const body = await readJson(req);
  // Create runs in one transaction on this request's client (naming-series
  // increment + child rows must land together).
  await client.query("begin");
  try {
    const created = await insertDoc(client, tenantId, doctype, body);
    await audit(client, tenantId, doctype, created.name, "create", { fields: Object.keys(body) });
    await client.query("commit");
    return { doctype, doc: created };
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
