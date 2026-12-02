// GET /api/workspace/navigation — the double sidebar:
// Sunny's 13 sidebar sections (NAV_SECTIONS) + the portal domains
// portal domains from his SUBMARKET.html DOMAINS registry (143 screens).
import { handler } from "@/lib/route";
import { NAVMAP, PORTAL_DOMAINS } from "@/lib/nav";

export const GET = handler(async () => {
  const portalScreens = PORTAL_DOMAINS.reduce(
    (n, d) => n + d.groups.reduce((m, g) => m + g.screens.length, 0),
    0
  );
  return {
    modules: NAVMAP,
    portal_domains: PORTAL_DOMAINS,
    counts: {
      modules: NAVMAP.length,
      doctypes: NAVMAP.reduce((n, m) => n + m.entries.length, 0),
      portal_domains: PORTAL_DOMAINS.length,
      portal_screens: portalScreens,
    },
  };
});
