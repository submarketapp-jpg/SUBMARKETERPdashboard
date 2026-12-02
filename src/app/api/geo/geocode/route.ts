// GET /api/geo/geocode?text=&mode=autocomplete|search&lat=&lon= — Pelias.
import { handler, parseQuery } from "@/lib/route";
import { autocomplete, search } from "@/lib/pelias";
export const GET = handler(async (_c, _t, req) => {
  const q = parseQuery(req);
  const text = (q.get("text") ?? "").trim();
  if (text.length < 3) return { results: [] };
  const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
  const results = q.get("mode") === "search" ? await search(text) : await autocomplete(text, Number.isFinite(lat) && Number.isFinite(lon) && q.get("lat") ? { lat, lon } : undefined);
  return { results };
});
