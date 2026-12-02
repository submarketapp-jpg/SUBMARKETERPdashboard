// POST /api/jobs/acknowledge {job_id} — mark a finished job acknowledged
// so it leaves the review queue. Only done/failed jobs can be acknowledged.
import { handler, readJson } from "@/lib/route";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const jobId = String(body.job_id ?? "");
  if (!jobId) throw new Error("Body needs {job_id}");
  const { rows } = await client.query(
    `update app_job set status = 'acknowledged', updated_at = now()
      where tenant_id = $1 and id = $2 and status in ('done','failed') returning *`,
    [tenantId, jobId]
  );
  if (rows.length === 0) {
    throw new Error(`Job ${jobId} not found or not in a done/failed state`);
  }
  return { job: rows[0] };
});
