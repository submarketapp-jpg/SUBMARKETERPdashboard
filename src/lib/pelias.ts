// lib/pelias.ts — Pelias geocoder client. Self-hosted Pelias (PELIAS_URL,
// e.g. http://pelias-api:4000) or hosted Pelias at geocode.earth
// (PELIAS_URL=https://api.geocode.earth + PELIAS_API_KEY). Same /v1 API.
export type GeoHit = { label: string; lat: number; lon: number; street?: string; housenumber?: string; city?: string; state?: string; postalcode?: string; county?: string; country?: string; layer?: string; confidence?: number; source?: string };

export function peliasConfigured() {
  return Boolean(process.env.PELIAS_URL);
}

async function call(path: string, params: Record<string, string>) {
  const base = process.env.PELIAS_URL;
  if (!base) throw new Error("Geocoding is not configured: set PELIAS_URL (self-hosted Pelias) or PELIAS_URL=https://api.geocode.earth with PELIAS_API_KEY");
  const u = new URL(`/v1/${path}`, base);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (process.env.PELIAS_API_KEY) u.searchParams.set("api_key", process.env.PELIAS_API_KEY);
  const r = await fetch(u, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!r.ok) throw new Error(`Pelias ${path} failed: HTTP ${r.status}`);
  const j = (await r.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }[] };
  return (j.features ?? []).map((f) => {
    const p = f.properties;
    return {
      label: String(p.label ?? p.name ?? ""), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      street: p.street as string, housenumber: p.housenumber as string, city: (p.locality ?? p.localadmin) as string,
      state: (p.region_a ?? p.region) as string, postalcode: p.postalcode as string, county: p.county as string,
      country: p.country_a as string, layer: p.layer as string, confidence: p.confidence as number, source: p.source as string,
    } satisfies GeoHit;
  });
}

// Fallbacks when PELIAS_URL is not set, so addresses still resolve:
//   search → U.S. Census Bureau Geocoder (rooftop-interpolated, no key)
//   autocomplete / reverse → Photon (OpenStreetMap, komoot; no key)
const STATE_ABBR: Record<string, string> = { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "Puerto Rico": "PR" };

async function photon(path: "api" | "reverse", params: Record<string, string>): Promise<GeoHit[]> {
  const u = new URL(`https://photon.komoot.io/${path}/`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "Submarket/1.0" }, cache: "no-store" });
  if (!r.ok) throw new Error(`Geocoder failed: HTTP ${r.status}`);
  const j = (await r.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: Record<string, string> }[] };
  return (j.features ?? [])
    .filter((f) => !f.properties.countrycode || f.properties.countrycode === "US")
    .map((f) => {
      const p = f.properties;
      const street = p.street ?? (p.type === "street" ? p.name : undefined);
      const line1 = [p.housenumber, street].filter(Boolean).join(" ") || p.name;
      const state = STATE_ABBR[p.state] ?? p.state;
      return {
        label: [line1, p.city, [state, p.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", "),
        lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], street, housenumber: p.housenumber, city: p.city,
        state, postalcode: p.postcode, county: p.county, country: "USA", layer: p.housenumber ? "address" : p.type, source: "photon",
      } satisfies GeoHit;
    });
}

async function census(text: string): Promise<GeoHit[]> {
  const u = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  u.searchParams.set("address", text);
  u.searchParams.set("benchmark", "Public_AR_Current");
  u.searchParams.set("format", "json");
  const r = await fetch(u, { cache: "no-store" });
  if (!r.ok) throw new Error(`Census geocoder failed: HTTP ${r.status}`);
  const j = (await r.json()) as { result?: { addressMatches?: { matchedAddress: string; coordinates: { x: number; y: number }; addressComponents: Record<string, string> }[] } };
  const hits = (j.result?.addressMatches ?? []).map((m) => {
    const a = m.addressComponents;
    const [line1] = m.matchedAddress.split(",");
    return {
      label: m.matchedAddress, lon: m.coordinates.x, lat: m.coordinates.y, street: [a.preDirection, a.streetName, a.suffixType, a.suffixDirection].filter(Boolean).join(" "),
      housenumber: line1.split(" ")[0], city: a.city, state: a.state, postalcode: a.zip, country: "USA", layer: "address", source: "census",
    } satisfies GeoHit;
  });
  return hits.length ? hits : photon("api", { q: text, limit: "5" });
}

export function autocomplete(text: string, focus?: { lat: number; lon: number }) {
  if (!peliasConfigured()) return photon("api", { q: text, limit: "8", ...(focus ? { lat: String(focus.lat), lon: String(focus.lon) } : {}) });
  const p: Record<string, string> = { text, "boundary.country": process.env.PELIAS_COUNTRY ?? "USA", size: "8" };
  if (focus) {
    p["focus.point.lat"] = String(focus.lat);
    p["focus.point.lon"] = String(focus.lon);
  }
  return call("autocomplete", p);
}
export function search(text: string) {
  if (!peliasConfigured()) return census(text);
  return call("search", { text, "boundary.country": process.env.PELIAS_COUNTRY ?? "USA", size: "5" });
}
export function reverse(lat: number, lon: number) {
  if (!peliasConfigured()) return photon("reverse", { lat: String(lat), lon: String(lon), limit: "1" });
  return call("reverse", { "point.lat": String(lat), "point.lon": String(lon), size: "1" });
}
