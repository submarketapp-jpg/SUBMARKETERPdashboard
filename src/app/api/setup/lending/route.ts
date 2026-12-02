// POST /api/setup/lending — add the starter loan programs, purposes and
// document types to an existing company (idempotent).
import { handler, readJson } from "@/lib/route";
import { seedLending } from "@/lib/setup-lending";
export const POST = handler(async (client, tenantId, req, _p, user) => {
  if (!["owner", "admin"].includes(user.role)) throw new Error("Only an owner or admin can change lending setup (permission)");
  const body = await readJson(req);
  const co = body.company ? String(body.company) : (await client.query(`select name from company where tenant_id=$1 order by creation limit 1`, [tenantId])).rows[0]?.name;
  if (!co) throw new Error("Set up a company first");
  await client.query("begin");
  try {
    const r = await seedLending(client, tenantId, co);
    await client.query("commit");
    return r;
  } catch (e) { await client.query("rollback"); throw e; }
});
