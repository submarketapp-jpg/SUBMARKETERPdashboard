// POST /api/files (multipart "file", optional doctype/docname) → {url}. GET ?doctype=&docname= lists.
import { handler, parseQuery } from "@/lib/route";
export const POST = handler(async (c, t, req, _p, u) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) throw new Error("file is required");
  const video = (file.type || "").startsWith("video/");
  if (file.size > (video ? 50 : 10) * 1024 * 1024) throw new Error(video ? "Videos must be 50 MB or smaller" : "Files must be 10 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const { rows } = await c.query(
    `insert into app_file (tenant_id, file_name, content_type, size_bytes, data, doctype, docname, owner) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [t, file.name, file.type || "application/octet-stream", file.size, buf, fd.get("doctype") || null, fd.get("docname") || null, u.email]);
  return { id: rows[0].id, url: `/api/files/${rows[0].id}/${encodeURIComponent(file.name)}`, file_name: file.name };
});
export const DELETE = handler(async (c, t, req) => {
  const id = parseQuery(req).get("id");
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error("File not found");
  await c.query(`delete from app_file where tenant_id=$1 and id=$2`, [t, id]);
  return { ok: true };
});
export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req);
  const { rows } = await c.query(`select id, file_name, content_type, size_bytes, owner, created_at from app_file where tenant_id=$1 and doctype=$2 and docname=$3 order by created_at desc`, [t, q.get("doctype"), q.get("docname")]);
  return { files: rows.map((r) => ({ ...r, url: `/api/files/${r.id}/${encodeURIComponent(r.file_name)}` })) };
});
