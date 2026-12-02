// /api/members — Manage users (Company settings). Owners/admins invite by
// email; the invitee joins this workspace when they sign up / sign in.
import { handler, readJson, parseQuery } from "@/lib/route";
export const GET = handler(async (c, t) => ({
  members: (await c.query(`select user_id, email, full_name, role, created_at from app_member where tenant_id=$1 order by created_at`, [t])).rows,
  invites: (await c.query(`select id, email, role, invited_by, accepted_at, created_at from app_invite where tenant_id=$1 and accepted_at is null order by created_at desc`, [t])).rows,
}));
export const POST = handler(async (c, t, req, _p, u) => {
  if (!["owner", "admin"].includes(u.role)) throw new Error("Only owners and admins can invite users (permission)");
  const b = await readJson(req);
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email");
  const role = ["admin", "member", "viewer"].includes(String(b.role)) ? String(b.role) : "member";
  const { rows } = await c.query(`insert into app_invite (tenant_id, email, role, invited_by) values ($1,$2,$3,$4) returning id, email, role`, [t, email, role, u.email]);
  return { invite: rows[0] };
});
export const PATCH = handler(async (c, t, req, _p, u) => {
  if (u.role !== "owner" && u.role !== "admin") throw new Error("Only owners and admins can change roles (permission)");
  const b = await readJson(req);
  await c.query(`update app_member set role=$3 where tenant_id=$1 and user_id=$2 and role <> 'owner'`, [t, b.user_id, b.role]);
  return { ok: true };
});
export const DELETE = handler(async (c, t, req, _p, u) => {
  if (u.role !== "owner" && u.role !== "admin") throw new Error("Only owners and admins can remove users (permission)");
  const q = parseQuery(req);
  if (q.get("invite")) await c.query(`delete from app_invite where tenant_id=$1 and id=$2`, [t, q.get("invite")]);
  else await c.query(`delete from app_member where tenant_id=$1 and user_id=$2 and role <> 'owner'`, [t, q.get("user_id")]);
  return { ok: true };
});
