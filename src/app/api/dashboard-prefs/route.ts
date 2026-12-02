// /api/dashboard-prefs?board=investor — the Customize drawer's saved layout.
import { handler, readJson, parseQuery } from "@/lib/route";

export const GET = handler(async (c, t, req, _p, user) => {
  const board = parseQuery(req).get("board") ?? "investor";
  const { rows } = await c.query(`select widgets from app_dashboard_pref where user_id=$1 and tenant_id=$2 and board=$3`, [user.id, t, board]);
  return { board, widgets: rows[0]?.widgets ?? null };
});

export const PUT = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const board = String(b.board ?? "investor");
  const widgets = Array.isArray(b.widgets) ? b.widgets.map(String).slice(0, 40) : [];
  await c.query(
    `insert into app_dashboard_pref (user_id, tenant_id, board, widgets, updated_at) values ($1,$2,$3,$4::jsonb, now())
     on conflict (user_id, tenant_id, board) do update set widgets = excluded.widgets, updated_at = now()`,
    [user.id, t, board, JSON.stringify(widgets)]
  );
  return { board, widgets };
});
