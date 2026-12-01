// GET /api/jobs — the closing-review queue (app_job). ?status= filters.
// POST {kind, payload} enqueues a job. Kinds: closing_review.
import { handler, parseQuery, readJson } from "@/lib/route";

export const GET = handler(async (client, tenantId, req) => {
  const status = parseQuery(req).get("status");
  const { rows } = await client.query(
    `select id, kind, status, payload, result, created_at, updated_at from app_job
      where tenant_id = $1 ${status ? "and status = $2" : ""}
      order by created_at desc limit 100`,
    status ? [tenantId, status] : [tenantId]
  );
  return { jobs: rows };
});

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const kind = String(body.kind ?? "");
  if (kind !== "closing_review") {
    throw new Error(`Unknown job kind "${kind}". Supported: closing_review.`);
  }
  const payload = (body.payload ?? {}) as Record<string, unknown>;
  if (!payload.opportunity) throw new Error("closing_review needs payload.opportunity");
  const { rows } = await client.query(
    `insert into app_job (tenant_id, kind, status, payload) values ($1, $2, 'queued', $3::jsonb) returning *`,
    [tenantId, kind, JSON.stringify(payload)]
  );
  return { job: rows[0] };
});
