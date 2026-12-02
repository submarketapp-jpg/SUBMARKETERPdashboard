// GET /api/geo/reverse?lat=&lon= — Pelias reverse geocode.
import { handler, parseQuery } from "@/lib/route";
import { reverse } from "@/lib/pelias";
export const GET = handler(async (_c, _t, req) => {
  const q = parseQuery(req);
  const r = await reverse(Number(q.get("lat")), Number(q.get("lon")));
  return { result: r[0] ?? null };
});
