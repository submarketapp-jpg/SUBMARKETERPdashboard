// /api/messages — workspace conversation threads (the Messages rail item).
// GET → threads with last message + count. POST {subject, body, ref_doctype?, ref_name?} → new thread.
import { handler, readJson, parseQuery } from "@/lib/route";

export const GET = handler(async (c, t, req) => {
  const q = parseQuery(req).get("q");
  const { rows } = await c.query(
    `select th.id, th.subject, th.ref_doctype, th.ref_name, th.created_by, th.last_at,
            (select body from app_message m where m.thread_id = th.id order by created_at desc limit 1) last_body,
            (select sender from app_message m where m.thread_id = th.id order by created_at desc limit 1) last_sender,
            (select count(*)::int from app_message m where m.thread_id = th.id) n
       from app_message_thread th where th.tenant_id = $1 ${q ? "and th.subject ilike $2" : ""}
      order by th.last_at desc limit 200`,
    q ? [t, `%${q}%`] : [t]
  );
  return rows;
});

export const POST = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const subject = String(b.subject ?? "").trim();
  const body = String(b.body ?? "").trim();
  if (!subject) throw new Error("Subject is required");
  if (!body) throw new Error("Write a message");
  const { rows } = await c.query(
    `insert into app_message_thread (tenant_id, subject, ref_doctype, ref_name, created_by) values ($1,$2,$3,$4,$5) returning id`,
    [t, subject, b.ref_doctype ?? null, b.ref_name ?? null, user.email]
  );
  await c.query(`insert into app_message (thread_id, tenant_id, sender, body) values ($1,$2,$3,$4)`, [rows[0].id, t, user.email, body]);
  return { id: rows[0].id };
});
