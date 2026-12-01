// GET /api/frappe/doctypes — the source catalog: every DocType with its
// controller hooks + whitelisted methods from the Frappe repos
// (lib/hooks-data.json). ?q= filters by name; ?with_hooks=1 keeps only
// DocTypes that have a controller hook or method.
import { handler, parseQuery } from "@/lib/route";
import hooksData from "@/lib/hooks-data.json";

export const GET = handler(async (_client, _tenantId, req) => {
  const q = parseQuery(req);
  const term = (q.get("q") ?? "").toLowerCase();
  const withHooks = q.get("with_hooks") === "1";
  const rows = Object.entries(
    (hooksData as { doctypes: Record<string, { controller: string | null; hooks: Record<string, number>; methods: { method: string; line: number }[] }> }).doctypes
  )
    .filter(([name, r]) => {
      if (term && !name.toLowerCase().includes(term)) return false;
      if (withHooks && Object.keys(r.hooks).length === 0 && r.methods.length === 0) return false;
      return true;
    })
    .map(([name, r]) => ({ name, ...r }));
  return {
    total: rows.length,
    with_hooks: rows.filter((r) => Object.keys(r.hooks).length > 0 || r.methods.length > 0).length,
    rows,
  };
});
