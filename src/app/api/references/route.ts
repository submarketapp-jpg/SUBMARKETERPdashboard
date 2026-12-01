// GET /api/references — the DocType cross-reference: every Link / Dynamic
// Link / Table field in the schema, so the client can show what points at
// what. Built from app_docfield at request time (tenant overrides included).
import { handler } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows } = await client.query(
    `select doctype, fieldname, fieldtype, options from app_docfield_render
      where (tenant_id = $1 or tenant_id is null)
        and fieldtype in ('Link','Dynamic Link','Table')
      order by doctype, idx`,
    [tenantId]
  );
  // Tenant override wins: keep the last row per (doctype, fieldname).
  const seen = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    seen.set(`${r.doctype}\u0000${r.fieldname}`, r as Record<string, unknown>);
  }
  return { total: seen.size, references: [...seen.values()] };
});
