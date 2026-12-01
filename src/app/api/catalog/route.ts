// GET /api/catalog — the full DocType catalog: 1,322 DocTypes with module,
// table, autoname, submittable + virtual flags. Filter with ?module=,
// ?q= (name search), ?virtual=1, ?submittable=1.
import { handler, parseQuery } from "@/lib/route";
import { DOCTYPES } from "@/lib/doctypes-meta";

export const GET = handler(async (_client, _tenantId, req) => {
  const q = parseQuery(req);
  const moduleName = q.get("module");
  const term = (q.get("q") ?? "").toLowerCase();
  const virtual = q.get("virtual");
  const submittable = q.get("submittable");
  const rows = Object.entries(DOCTYPES)
    .filter(([name, m]) => {
      if (moduleName && m.module !== moduleName) return false;
      if (term && !name.toLowerCase().includes(term)) return false;
      if (virtual === "1" && !m.is_virtual) return false;
      if (virtual === "0" && m.is_virtual) return false;
      if (submittable === "1" && !m.is_submittable) return false;
      return true;
    })
    .map(([name, m]) => ({ name, ...m }));
  const modules = [...new Set(Object.values(DOCTYPES).map((m) => m.module))].sort();
  return {
    total: rows.length,
    virtual: Object.values(DOCTYPES).filter((m) => m.is_virtual).length,
    submittable: Object.values(DOCTYPES).filter((m) => m.is_submittable).length,
    modules,
    rows,
  };
});
