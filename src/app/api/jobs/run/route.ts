// POST /api/jobs/run {job_id} — run a queued job synchronously and return
// its result. The closing review checks title class, debt position,
// confidence, offer and close date on the opportunity.
import { handler, readJson } from "@/lib/route";
import { runClosingReview } from "@/lib/lifecycle";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const jobId = String(body.job_id ?? "");
  if (!jobId) throw new Error("Body needs {job_id}");
  await client.query("begin");
  try {
    const result = await runClosingReview(client, tenantId, jobId);
    await client.query("commit");
    return { job_id: jobId, result };
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
