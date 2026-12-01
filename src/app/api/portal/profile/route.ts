// GET /api/portal/profile — My Account: the workspace + this tenant's alert
// preferences (app_alert_pref). POST {alerts} upserts the preferences.
// There is no user-profile DocType in the schema; the account is the
// workspace itself.
import { handler, readJson } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows: ws } = await client.query(
    `select id, slug, name, created_at from app_workspace where id = $1`,
    [tenantId]
  );
  const { rows: prefs } = await client.query(
    `select key, value from app_alert_pref where tenant_id = $1 order by key`,
    [tenantId]
  );
  const alerts: Record<string, unknown> = {};
  for (const p of prefs) alerts[p.key as string] = p.value;
  return { workspace: ws[0] ?? null, alerts };
});

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const alerts = (body.alerts ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(alerts)) {
    await client.query(
      `insert into app_alert_pref (tenant_id, key, value) values ($1, $2, $3::jsonb)
       on conflict (tenant_id, key) do update set value = excluded.value, updated_at = now()`,
      [tenantId, k, JSON.stringify(v)]
    );
  }
  return { saved: Object.keys(alerts).length };
});
