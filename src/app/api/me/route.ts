// GET /api/me — signed-in user, role, workspaces and companies for the top rail.
import { handler } from "@/lib/route";
import { listWorkspaces } from "@/lib/tenant";
import { authEnabled } from "@/lib/supabase-server";
export const GET = handler(async (c, t, _req, _p, user) => {
  const workspaces = await listWorkspaces();
  const { rows: companies } = await c.query(`select name, abbr, default_currency from company where tenant_id=$1 order by creation`, [t]);
  const { rows: m } = await c.query(`select persona, onboarded_at, onboarding->>'property' property from app_member where user_id=$1 and tenant_id=$2`, [user.id, t]);
  const { rows: k } = await c.query(`select section, status from app_kyc where user_id=$1 and tenant_id=$2`, [user.id, t]);
  const persona = (m[0]?.persona as string) ?? "investor";
  return { persona, onboarded_at: m[0]?.onboarded_at ?? null, property: m[0]?.property ?? null, kyc: Object.fromEntries(k.map((r) => [r.section, r.status])), user, workspace: workspaces.find((w) => w.id === t) ?? null, workspaces, companies, auth: authEnabled() };
});
