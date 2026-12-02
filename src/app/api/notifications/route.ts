// /api/notifications — bell menu. GET lists; POST {id}|{all:true} marks read.
import { handler, readJson } from "@/lib/route";
export const GET = handler(async (c, t, _r, _p, u) => {
  const { rows } = await c.query(
    `select id, subject, body, doctype, docname, href, kind, read_at, created_at from app_notification
      where tenant_id=$1 and (owner is null or owner=$2) order by created_at desc limit 50`, [t, u.email]);
  return { notifications: rows, unread: rows.filter((r) => !r.read_at).length };
});
export const POST = handler(async (c, t, req, _p, u) => {
  const b = await readJson(req);
  if (b.all) await c.query(`update app_notification set read_at=now() where tenant_id=$1 and (owner is null or owner=$2) and read_at is null`, [t, u.email]);
  else await c.query(`update app_notification set read_at=now() where tenant_id=$1 and id=$2`, [t, b.id]);
  return { ok: true };
});
