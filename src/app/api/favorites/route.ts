// /api/favorites — the Favorites menu on the top rail (per user).
import { handler, readJson, parseQuery } from "@/lib/route";
export const GET = handler(async (c, t, _r, _p, u) => ({
  favorites: (await c.query(`select id, label, href from app_favorite where tenant_id=$1 and owner=$2 order by created_at`, [t, u.email])).rows,
}));
export const POST = handler(async (c, t, req, _p, u) => {
  const b = await readJson(req);
  if (!b.href || !b.label) throw new Error("label and href are required");
  await c.query(`delete from app_favorite where tenant_id=$1 and owner=$2 and href=$3`, [t, u.email, b.href]);
  const { rows } = await c.query(`insert into app_favorite (tenant_id, owner, label, href) values ($1,$2,$3,$4) returning id, label, href`, [t, u.email, String(b.label), String(b.href)]);
  return { favorite: rows[0] };
});
export const DELETE = handler(async (c, t, req, _p, u) => {
  const href = parseQuery(req).get("href");
  await c.query(`delete from app_favorite where tenant_id=$1 and owner=$2 and href=$3`, [t, u.email, href]);
  return { ok: true };
});
