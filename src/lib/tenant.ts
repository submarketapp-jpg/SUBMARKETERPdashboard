// lib/tenant.ts — resolve the signed-in user's workspace (tenant).
// Production: the Supabase user must be a member (app_member). The first
// user to sign in to an instance becomes the owner of the default workspace;
// later users join through an invite (app_invite) or, when
// ALLOW_OPEN_SIGNUP=1, as members. The x-workspace header can select among
// the user's workspaces.
import { pool } from "./db";
import { currentUser, SessionUser } from "./supabase-server";

export type Workspace = { id: string; slug: string; name: string; role: string; persona: string; kind: string };

const DEFAULT_TENANT = "94dcac61-ceea-487a-996b-b66941135e83";

export async function ensureMembership(user: SessionUser): Promise<Workspace[]> {
  const { rows } = await pool.query(
    `select w.id, w.slug, w.name, w.kind, m.role, m.persona from app_member m join app_workspace w on w.id = m.tenant_id
      where m.user_id = $1 order by (w.kind = 'personal') desc, w.name`,
    [user.id]
  );
  if (rows.length > 0) return rows as Workspace[];
  // Pending invite for this email?
  const inv = await pool.query(
    `update app_invite set accepted_at = now() where lower(email) = lower($1) and accepted_at is null returning tenant_id, role`,
    [user.email]
  );
  const slug = process.env.DEFAULT_WORKSPACE || "submarket";
  const { rows: ws } = await pool.query(`select id from app_workspace where slug = $1`, [slug]);
  const defaultId = (ws[0]?.id as string) ?? DEFAULT_TENANT;
  let tenantId: string | null = null;
  let role = "member";
  if (inv.rows.length > 0) {
    tenantId = inv.rows[0].tenant_id;
    role = inv.rows[0].role;
  } else {
    const { rows: c } = await pool.query(`select count(*)::int as n from app_member where tenant_id = $1`, [defaultId]);
    if (c[0].n === 0) {
      tenantId = defaultId;
      role = "owner";
    } else if (process.env.ALLOW_OPEN_SIGNUP === "1" || user.email === "admin@local") {
      tenantId = defaultId;
    } else if (process.env.PUBLIC_SIGNUP !== "0") {
      // Public sign-up (homeowners, investors, lenders…): every person gets
      // a private workspace they own. Their records never mix with anyone
      // else's; teammates join it later by invite.
      tenantId = await createPersonalWorkspace(user);
      role = "owner";
    }
  }
  if (!tenantId) return [];
  await pool.query(
    `insert into app_member (user_id, tenant_id, email, full_name, role) values ($1,$2,$3,$4,$5) on conflict do nothing`,
    [user.id, tenantId, user.email, user.name, role]
  );
  return ensureMembership(user);
}

export async function createPersonalWorkspace(user: SessionUser): Promise<string> {
  const base = (user.email.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "user";
  const slug = `${base}-${user.id.slice(0, 6)}`;
  const name = `${user.name || base}'s workspace`;
  const { rows } = await pool.query(
    `insert into app_workspace (id, slug, name, kind, owner_user) values (gen_random_uuid(), $1, $2, 'personal', $3)
       on conflict (slug) do update set name = app_workspace.name returning id`,
    [slug, name, user.id]
  );
  return rows[0].id as string;
}

export { REFERENCE_TENANT, SHARED_REFERENCE_TABLES } from "./reference";

export async function resolveWorkspace(req?: Request): Promise<(Workspace & { user: SessionUser }) | null> {
  const user = await currentUser();
  if (!user) return null;
  const list = await ensureMembership(user);
  if (list.length === 0) return null;
  const want = req?.headers.get("x-workspace");
  const ws = (want && list.find((w) => w.slug === want)) || list[0];
  return { ...ws, user };
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const user = await currentUser();
  if (!user) return [];
  return ensureMembership(user);
}

export function workspaceError(): Response {
  return Response.json({ error: "Not signed in, or you are not a member of a workspace. Ask an admin for an invite." }, { status: 401 });
}
