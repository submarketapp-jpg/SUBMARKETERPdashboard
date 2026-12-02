// GET /api/setup — is a Company configured?  POST — run the setup wizard.
import { handler, readJson } from "@/lib/route";
import { setupCompany, SetupInput } from "@/lib/setup";
export const GET = handler(async (client, tenantId) => {
  const { rows } = await client.query(`select name, abbr, default_currency, country, tax_id, email, phone_no, website from company where tenant_id = $1 order by creation`, [tenantId]);
  return { configured: rows.length > 0, companies: rows };
});
export const POST = handler(async (client, tenantId, req, _p, user) => {
  if (!["owner", "admin"].includes(user.role)) throw new Error("Only an owner or admin can set up a company (permission)");
  const body = (await readJson(req)) as unknown as SetupInput;
  await client.query("begin");
  try {
    const r = await setupCompany(client, tenantId, body);
    await client.query("commit");
    return r;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
