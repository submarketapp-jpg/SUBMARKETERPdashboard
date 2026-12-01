// GET /api/underwriting?opportunity=<name> — run the live calculator on an
// Opportunity (+ its linked Item) and persist the result to the opportunity.
// POST {opportunity} does the same for clients that prefer a body.
import { handler, parseQuery, readJson } from "@/lib/route";
import { runUnderwriting } from "@/lib/lifecycle";

export const GET = handler(async (client, tenantId, req) => {
  const name = parseQuery(req).get("opportunity") ?? "";
  if (!name) throw new Error("Pass ?opportunity=<name>");
  return runUnderwriting(client, tenantId, name);
});

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const name = String(body.opportunity ?? "");
  if (!name) throw new Error("Body needs {opportunity: <name>}");
  return runUnderwriting(client, tenantId, name);
});
