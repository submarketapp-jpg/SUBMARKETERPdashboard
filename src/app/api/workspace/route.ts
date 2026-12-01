// GET /api/workspace — the resolved workspace (tenant) for this request.
import { handler, parseQuery } from "@/lib/route";
import { listWorkspaces } from "@/lib/tenant";

export const GET = handler(async (client, tenantId, req) => {
  const q = parseQuery(req);
  const { rows } = await client.query(
    "select id, slug, name, created_at from app_workspace where id = $1",
    [tenantId]
  );
  const ws = rows[0];
  return {
    workspace: ws,
    tenant_id: tenantId,
    all: q.get("all") === "1" ? await listWorkspaces() : undefined,
  };
});
