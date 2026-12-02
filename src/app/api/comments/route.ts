// /api/comments?doctype=&name= — form timeline comments (Frappe Comment).
import { handler, readJson, parseQuery } from "@/lib/route";
export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const { rows } = await c.query(`select id, owner, content, created_at from app_comment where tenant_id=$1 and doctype=$2 and docname=$3 order by created_at`, [t, q.get("doctype"), q.get("name")]);
  return { comments: rows };
});
export const POST = handler(async (c, t, req, _p, u) => {
  const b = await readJson(req);
  const content = String(b.content ?? "").trim();
  if (!content) throw new Error("Comment is empty");
  const { rows } = await c.query(`insert into app_comment (tenant_id, doctype, docname, owner, content) values ($1,$2,$3,$4,$5) returning id, owner, content, created_at`, [t, b.doctype, b.name, u.email, content]);
  return { comment: rows[0] };
});
