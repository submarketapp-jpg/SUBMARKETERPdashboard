// GET /api/files/:id[/name] — streams an attachment from app_file.
import { handler } from "@/lib/route";
export const GET = handler(async (c, t, _req, p) => {
  if (!/^[0-9a-f-]{36}$/.test(p.id)) throw new Error("File not found");
  const { rows } = await c.query(`select file_name, content_type, data from app_file where id=$2 and (tenant_id=$1 or (doctype='Item' and (content_type like 'image/%' or content_type like 'video/%') and exists (select 1 from item i where i.tenant_id=app_file.tenant_id and i.name=app_file.docname and i.listed_at is not null)))`, [t, p.id]);
  if (!rows[0]) throw new Error("File not found");
  return new Response(rows[0].data, { headers: { "content-type": rows[0].content_type, "content-disposition": `inline; filename="${encodeURIComponent(rows[0].file_name)}"`, "cache-control": "private, max-age=3600" } });
});
