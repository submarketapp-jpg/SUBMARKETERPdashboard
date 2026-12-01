// GET /api/frappe/sidebars — the workspace/sidebar definitions found in the
// Frappe repos (workspace/*.json), plus this app's own navigation, so the
// client can show which source sidebars exist and which this app implements.
// The Desk workspaces are served from app_desk_workspace in the database
// (populated by build_behavior.py), not from the static JSON — the database
// is the runtime source, the JSON is the build input.
import { handler } from "@/lib/route";
import hooksData from "@/lib/hooks-data.json";
import { NAVMAP, PORTAL_DOMAINS } from "@/lib/nav";
import { getWorkspaces } from "@/lib/meta";

export const GET = handler(async (client, tenantId) => {
  const data = hooksData as { workspaces: { app: string; path: string; name: string | null; label: string | null }[] };
  const dbWorkspaces = await getWorkspaces(tenantId);
  void client;
  return {
    source_workspaces: data.workspaces,
    source_count: data.workspaces.length,
    db_workspaces: dbWorkspaces.map((w) => ({
      name: w.name,
      label: w.label,
      module: w.module,
      app: w.app,
      icon: w.icon,
      links: w.links.filter((l) => !l.hidden),
      link_count: w.links.filter((l) => !l.hidden).length,
    })),
    db_workspace_count: dbWorkspaces.length,
    app_modules: NAVMAP.map((m) => ({ name: m.name, entries: m.entries.length })),
    portal_domains: PORTAL_DOMAINS.map((d) => ({
      key: d.key,
      label: d.label,
      screens: d.groups.reduce((n, g) => n + g.screens.length, 0),
    })),
  };
});
