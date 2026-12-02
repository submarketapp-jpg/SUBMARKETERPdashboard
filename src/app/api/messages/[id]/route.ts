// /api/messages/[id] — GET a thread's messages, POST {body} to reply.
import { handler, readJson } from "@/lib/route";

export const GET = handler(async (c, t, _req, p) => {
  const { rows: th } = await c.query(`select * from app_message_thread where tenant_id=$1 and id=$2`, [t, p.id]);
  if (!th[0]) throw new Error("Conversation not found");
  const { rows } = await c.query(`select id, sender, body, created_at from app_message where tenant_id=$1 and thread_id=$2 order by created_at`, [t, p.id]);
  return { thread: th[0], messages: rows };
});

export const POST = handler(async (c, t, req, p, user) => {
  const b = await readJson(req);
  const body = String(b.body ?? "").trim();
  if (!body) throw new Error("Write a message");
  const { rowCount } = await c.query(`update app_message_thread set last_at=now() where tenant_id=$1 and id=$2`, [t, p.id]);
  if (!rowCount) throw new Error("Conversation not found");
  const { rows } = await c.query(`insert into app_message (thread_id, tenant_id, sender, body) values ($1,$2,$3,$4) returning id, sender, body, created_at`, [p.id, t, user.email, body]);
  return rows[0];
});
