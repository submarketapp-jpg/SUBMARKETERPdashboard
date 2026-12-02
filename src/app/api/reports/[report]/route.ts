// GET /api/reports/:report?from=&to=&as_of=&account=&party=&company=
import { handler, parseQuery } from "@/lib/route";
import { runReport } from "@/lib/reports";
export const GET = handler(async (client, tenantId, req, params) => {
  const q = parseQuery(req);
  const f: Record<string, string> = {};
  for (const k of ["from", "to", "as_of", "account", "party", "party_type", "company"]) if (q.get(k)) f[k] = q.get(k)!;
  return runReport(client, tenantId, params.report, f);
});
