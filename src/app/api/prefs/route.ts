// /api/prefs?key= — per-user UI preferences (dashboard widgets, list columns).
import { handler, parseQuery, readJson } from "@/lib/route";
// ?scope=company (or body.scope) stores one company-wide value (document
// layouts, branding) under the reserved owner "__company__"; only owners
// and admins may change it.
const COMPANY = "__company__";
export const GET = handler(async (c, t, req, _p, u) => {
  const q = parseQuery(req);
  const key = q.get("key") ?? "";
  const owner = q.get("scope") === "company" ? COMPANY : u.email;
  const { rows } = await c.query(`select value from app_user_pref where tenant_id=$1 and owner=$2 and key=$3`, [t, owner, key]);
  return { key, value: rows[0]?.value ?? null };
});
export const PUT = handler(async (c, t, req, _p, u) => {
  const b = await readJson(req);
  if (!b.key) throw new Error("key is required");
  const company = b.scope === "company";
  if (company && !["owner", "admin"].includes(String(u.role))) throw new Error("Only owners and admins can change company settings");
  await c.query(`insert into app_user_pref (tenant_id, owner, key, value) values ($1,$2,$3,$4) on conflict (tenant_id, owner, key) do update set value=excluded.value, updated_at=now()`, [t, company ? COMPANY : u.email, String(b.key), JSON.stringify(b.value ?? null)]);
  return { ok: true };
});
