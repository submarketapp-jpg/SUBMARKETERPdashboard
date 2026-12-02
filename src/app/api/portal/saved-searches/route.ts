// GET /api/portal/saved-searches — the tenant's saved searches
// (app_saved_search). POST {name, doctype, filters} creates one.
import { handler, readJson } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows } = await client.query(
    `select id, name, doctype, filters, created_at from app_saved_search
      where tenant_id = $1 order by created_at desc`,
    [tenantId]
  );
  return { searches: rows };
});

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const name = String(body.name ?? "");
  const doctype = String(body.doctype ?? "");
  if (!name || !doctype) throw new Error("Body needs {name, doctype, filters?}");
  const { rows } = await client.query(
    `insert into app_saved_search (tenant_id, name, doctype, filters)
     values ($1, $2, $3, $4::jsonb) returning *`,
    [tenantId, name, doctype, JSON.stringify(body.filters ?? {})]
  );
  return { search: rows[0] };
});
