"use client";
// Property search — the map + card-grid screen (Find Deals / Buy). MapLibre GL
// on OpenFreeMap vector tiles; properties come from PostGIS
// (/api/geo/properties: bbox on item.geom with a GIST index, own records plus
// every listed property on the market); address search, reverse lookup and
// batch geocoding go through Pelias (/api/geo/*). Clicking a price pin or a
// card opens the smart drawer (photos, payment, offer, loan, analysis).
import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Map as MLMap, GeoJSONSource, MapMouseEvent } from "maplibre-gl";
import { Search, MapPin, Plus, Crosshair, X, Layers, ChevronDown, Landmark, ArrowRight, SlidersHorizontal } from "lucide-react";
import { api, money0, useToast, ErrorBox, useApi } from "@/components/ui";
import { PropertyCard, PropertyDrawer, STATUS, DISTRESS, pretty, type PropRow } from "@/components/property";

type Feature = { id: string; geometry: { coordinates: [number, number] }; properties: PropRow };
type Hit = { label: string; lat: number; lon: number; housenumber?: string; street?: string; city?: string; state?: string; postalcode?: string; county?: string };
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const enc = encodeURIComponent;
const TYPES: [string, string][] = [
  ["single_family", "House"], ["townhouse", "Townhouse"], ["condo", "Condo"], ["duplex", "Duplex"], ["triplex", "Triplex"], ["quadplex", "Fourplex"],
  ["multifamily_small", "Multifamily (5–49)"], ["multifamily_institutional", "Multifamily (50+)"], ["mobile_manufactured", "Manufactured"], ["raw_land", "Land"], ["other", "Other"],
];
const short = (c: number) => { const d = c / 100; return d >= 1e6 ? `$${(d / 1e6).toFixed(d >= 1e7 ? 0 : 1)}M` : d >= 1e3 ? `$${Math.round(d / 1e3)}K` : `$${Math.round(d)}`; };

/** A stretchable rounded pill bitmap for MapLibre price markers. */
function pillImage(fill: string, stroke: string) {
  const r = 2, w = 40 * r, h = 26 * r;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d")!;
  g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 2 * r;
  g.beginPath(); g.roundRect(r, r, w - 2 * r, h - 2 * r, 12 * r); g.fill(); g.stroke();
  return { data: g.getImageData(0, 0, w, h), opts: { pixelRatio: r, stretchX: [[12 * r, w - 12 * r]] as [number, number][], stretchY: [[12 * r, h - 12 * r]] as [number, number][], content: [10 * r, 4 * r, w - 10 * r, h - 4 * r] as [number, number, number, number] } };
}

export default function MapScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const me = useApi<{ persona?: string }>("/api/me");
  const investor = me.data?.persona !== "homeowner";
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const ml = useRef<typeof import("maplibre-gl") | null>(null);
  const pin = useRef<import("maplibre-gl").Marker | null>(null);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [ungeocoded, setUngeocoded] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<Feature | null>(null);
  const [drop, setDrop] = useState<Hit | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [sort, setSort] = useState("newest");

  const KEYS = ["scope", "listed", "type", "min_price", "max_price", "min_sqft", "max_sqft", "min_lot", "max_lot", "beds", "baths", "distress", "status", "q"];
  const filters = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<string, string>, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const setFilters = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k);
    router.replace(`/app/map${p.toString() ? `?${p}` : ""}`);
  };

  const load = useCallback(async (fit = false) => {
    const m = map.current;
    if (!m) return;
    const b = m.getBounds();
    const qs = new URLSearchParams({ bbox: fit ? "-180,-85,180,85" : [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(5)).join(",") });
    for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v);
    try {
      const fc = await api<{ features: Feature[]; ungeocoded: number }>(`/api/geo/properties?${qs}`);
      const feats = fc.features.map((f) => ({ ...f, properties: { ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] } as PropRow }));
      setFeatures(feats);
      setUngeocoded(fc.ungeocoded);
      setErr(null);
      (m.getSource("props") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: feats.map((f) => {
          const price = Number(f.properties.list_price_cents || f.properties.estimated_value_cents || 0);
          return { type: "Feature", id: f.id, geometry: { type: "Point", coordinates: f.geometry.coordinates }, properties: { fid: f.id, label: price ? short(price) : "—", listed: f.properties.listed_at ? 1 : 0 } };
        }),
      } as never);
      if (fit && feats.length && ml.current) {
        const bounds = new ml.current.LngLatBounds();
        feats.forEach((f) => bounds.extend(f.geometry.coordinates));
        m.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 0 });
      }
    } catch (e) { setErr((e as Error).message); }
  }, [filters]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const featRef = useRef(features);
  featRef.current = features;

  useEffect(() => {
    let dead = false;
    (async () => {
      const lib = await import("maplibre-gl");
      if (dead || !box.current) return;
      ml.current = lib;
      const m = new lib.Map({ container: box.current, style: STYLE, center: [-89.98, 35.0], zoom: 9, attributionControl: { compact: true } });
      map.current = m;
      m.addControl(new lib.NavigationControl({ showCompass: false }), "bottom-right");
      m.addControl(new lib.GeolocateControl({ positionOptions: { enableHighAccuracy: false } }), "bottom-right");
      m.addControl(new lib.ScaleControl({ unit: "imperial" }), "bottom-left");
      m.on("load", () => {
        const a = pillImage("#ffffff", "#1c1917"), b = pillImage("#1c1917", "#1c1917"), c2 = pillImage("#f5f5f4", "#a8a29e");
        m.addImage("pill", a.data, a.opts as never);
        m.addImage("pill-on", b.data, b.opts as never);
        m.addImage("pill-off", c2.data, c2.opts as never);
        m.addSource("sat", { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, attribution: "Esri World Imagery" });
        m.addLayer({ id: "sat", type: "raster", source: "sat", layout: { visibility: "none" } });
        m.addSource("props", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "fid", cluster: true, clusterRadius: 48, clusterMaxZoom: 13 });
        m.addLayer({ id: "clusters", type: "circle", source: "props", filter: ["has", "point_count"], paint: { "circle-color": "#1c1917", "circle-opacity": 0.92, "circle-radius": ["step", ["get", "point_count"], 17, 10, 21, 50, 27], "circle-stroke-width": 3, "circle-stroke-color": "rgba(255,255,255,.9)" } });
        m.addLayer({ id: "cluster-count", type: "symbol", source: "props", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } });
        m.addLayer({
          id: "pts", type: "symbol", source: "props", filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": ["case", ["==", ["get", "listed"], 1], "pill", "pill-off"], "icon-text-fit": "both", "icon-allow-overlap": true, "text-allow-overlap": true,
            "text-field": ["get", "label"], "text-size": 12.5, "text-font": ["Noto Sans Bold"],
          },
          paint: { "text-color": "#1c1917" },
        });
        m.addLayer({
          id: "pts-on", type: "symbol", source: "props", filter: ["==", ["get", "fid"], ""],
          layout: { "icon-image": "pill-on", "icon-text-fit": "both", "icon-allow-overlap": true, "text-allow-overlap": true, "text-field": ["get", "label"], "text-size": 13.5, "text-font": ["Noto Sans Bold"] },
          paint: { "text-color": "#ffffff" },
        });
        m.on("click", "clusters", async (e) => {
          const f = m.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0];
          const z = await (m.getSource("props") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
          m.easeTo({ center: (f.geometry as unknown as { coordinates: [number, number] }).coordinates, zoom: z });
        });
        const pick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
          const id = e.features?.[0]?.properties?.fid;
          const f = featRef.current.find((x) => x.id === id);
          if (f) { setSel(f.id); setOpen(f); document.getElementById(`pc-${f.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
        };
        m.on("click", "pts", pick);
        m.on("click", "pts-on", pick);
        for (const l of ["clusters", "pts", "pts-on"]) {
          m.on("mouseenter", l, () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", l, () => (m.getCanvas().style.cursor = ""));
        }
        m.on("contextmenu", (e: MapMouseEvent) => reverseAt(e.lngLat.lat, e.lngLat.lng));
        m.on("moveend", () => loadRef.current());
        setReady(true);
      });
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (!ready) return;
    load(first.current);
    first.current = false;
  }, [ready, load]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer("sat")) return;
    m.setLayoutProperty("sat", "visibility", satellite ? "visible" : "none");
  }, [satellite, ready]);

  // Highlight the hovered card's / selected property's pin.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer("pts-on")) return;
    m.setFilter("pts-on", ["all", ["!", ["has", "point_count"]], ["==", ["get", "fid"], hover ?? sel ?? ""]]);
  }, [hover, sel, ready]);

  useEffect(() => {
    const m = map.current, lib = ml.current;
    pin.current?.remove();
    if (!m || !lib || !drop) return;
    pin.current = new lib.Marker({ color: "#1c1917" }).setLngLat([drop.lon, drop.lat]).addTo(m);
  }, [drop]);

  async function reverseAt(lat: number, lon: number) {
    try {
      const r = await api<{ results: Hit[] }>(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
      setDrop(r.results[0] ? { ...r.results[0], lat, lon } : { label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon });
    } catch (e) {
      setDrop({ label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon });
      toast((e as Error).message, "error");
    }
  }
  const goTo = (h: Hit) => { setDrop(h); map.current?.flyTo({ center: [h.lon, h.lat], zoom: 15 }); };
  const addHref = (h: Hit) => {
    const q = new URLSearchParams({ item_type: "property", item_group: "Properties", stock_uom: "Nos", latitude: String(h.lat), longitude: String(h.lon) });
    const street = [h.housenumber, h.street].filter(Boolean).join(" ");
    if (street) { q.set("address", street); q.set("item_name", street); }
    if (h.city) q.set("city", h.city);
    if (h.state) q.set("state", h.state);
    if (h.postalcode) q.set("zip", h.postalcode);
    if (h.county) q.set("county", h.county);
    return investor ? `/app/item/new?${q}` : `/app/sell?add=1&${q}`;
  };
  async function geocodeAll() {
    setBusy(true);
    try {
      const r = await api<{ results: { ok: boolean }[] }>("/api/geo/properties", { method: "POST", json: { ungeocoded: true } });
      toast(`Located ${r.results.filter((x) => x.ok).length} of ${r.results.length} properties`);
      load(true);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(false); }
  }

  const sorted = useMemo(() => {
    const price = (f: Feature) => Number(f.properties.list_price_cents || f.properties.estimated_value_cents || 0);
    const arr = [...features];
    if (sort === "price_asc") arr.sort((a, b) => price(a) - price(b));
    else if (sort === "price_desc") arr.sort((a, b) => price(b) - price(a));
    else if (sort === "sqft") arr.sort((a, b) => Number(b.properties.sqft ?? 0) - Number(a.properties.sqft ?? 0));
    else arr.sort((a, b) => String(b.properties.listed_at ?? "").localeCompare(String(a.properties.listed_at ?? "")));
    return arr;
  }, [features, sort]);

  const scope = filters.scope === "mine" ? "mine" : filters.listed === "1" ? "sale" : "all";
  const types = filters.type ? filters.type.split(",") : [];
  const range = (lo: string, hi: string, fmt: (n: number) => string) => (lo || hi ? `${lo ? fmt(Number(lo)) : "Any"} – ${hi ? fmt(Number(hi)) : "Any"}` : "");
  const activeCount = KEYS.filter((k) => k !== "scope" && k !== "listed" && filters[k]).length;

  return (
    <div className="ps">
      <div className="ps-bar" role="search">
        <AddressSearch onPick={goTo} center={() => { const c = map.current?.getCenter(); return c ? { lat: c.lat, lon: c.lng } : undefined; }} />
        <div className="ps-scope" role="group" aria-label="Which properties">
          {([["sale", "For sale"], ["all", investor ? "Market + mine" : "All"], ["mine", "Mine"]] as const).map(([k, l]) => (
            <button key={k} className={scope === k ? "on" : ""} aria-pressed={scope === k}
              onClick={() => setFilters({ scope: k === "mine" ? "mine" : "", listed: k === "sale" ? "1" : "" })}>{l}</button>
          ))}
        </div>
        <FilterPill label="Property type" value={types.length ? (types.length === 1 ? TYPES.find((t) => t[0] === types[0])?.[1] ?? pretty(types[0]) : `${types.length} types`) : ""} onClear={() => setFilters({ type: "" })}>
          {(close) => <TypePicker value={types} onApply={(v) => { setFilters({ type: v.join(",") }); close(); }} />}
        </FilterPill>
        <FilterPill label="Price" value={range(filters.min_price, filters.max_price, (n) => short(n))} onClear={() => setFilters({ min_price: "", max_price: "" })}>
          {(close) => <RangePicker unit="$" scale={100} lo={filters.min_price} hi={filters.max_price} presets={[100000, 200000, 300000, 500000, 750000, 1000000, 2000000]} fmt={(n) => short(n * 100)} onApply={(lo, hi) => { setFilters({ min_price: lo, max_price: hi }); close(); }} />}
        </FilterPill>
        <FilterPill label="Beds & baths" value={filters.beds || filters.baths ? `${filters.beds || "Any"}+ bd · ${filters.baths || "Any"}+ ba` : ""} onClear={() => setFilters({ beds: "", baths: "" })}>
          {(close) => <BedsBaths beds={filters.beds} baths={filters.baths} onApply={(b, ba) => { setFilters({ beds: b, baths: ba }); close(); }} />}
        </FilterPill>
        <FilterPill label="Building size" value={range(filters.min_sqft, filters.max_sqft, (n) => `${n.toLocaleString()} sqft`)} onClear={() => setFilters({ min_sqft: "", max_sqft: "" })}>
          {(close) => <RangePicker unit="sqft" scale={1} lo={filters.min_sqft} hi={filters.max_sqft} presets={[750, 1000, 1500, 2000, 3000, 5000, 10000]} fmt={(n) => `${n.toLocaleString()} sqft`} onApply={(lo, hi) => { setFilters({ min_sqft: lo, max_sqft: hi }); close(); }} />}
        </FilterPill>
        <FilterPill label="Land size" value={range(filters.min_lot, filters.max_lot, (n) => `${(n / 43560).toFixed(2)} ac`)} onClear={() => setFilters({ min_lot: "", max_lot: "" })}>
          {(close) => <RangePicker unit="acres" scale={43560} lo={filters.min_lot} hi={filters.max_lot} presets={[0.1, 0.25, 0.5, 1, 2, 5, 10]} fmt={(n) => `${n} ac`} onApply={(lo, hi) => { setFilters({ min_lot: lo, max_lot: hi }); close(); }} />}
        </FilterPill>
        {investor && (
          <FilterPill label="Signals" value={filters.distress ? DISTRESS[filters.distress] ?? pretty(filters.distress) : ""} onClear={() => setFilters({ distress: "" })}>
            {(close) => (
              <div role="listbox" aria-label="Distress signal" style={{ display: "grid", gap: 2 }}>
                {Object.entries(DISTRESS).map(([k, v]) => <button key={k} className={`menu-item ${filters.distress === k ? "on" : ""}`} onClick={() => { setFilters({ distress: k }); close(); }}>{v}</button>)}
              </div>
            )}
          </FilterPill>
        )}
        {activeCount > 0 && <button className="link-btn small" onClick={() => setFilters(Object.fromEntries(KEYS.filter((k) => k !== "scope" && k !== "listed").map((k) => [k, ""])))}>Clear filters</button>}
      </div>

      <div className="ps-body">
        <div className="ps-map">
          <div ref={box} style={{ position: "absolute", inset: 0 }} aria-label="Map of properties" role="region" />
          <div className="ps-tools">
            <button className={`btn map-btn ${satellite ? "on" : ""}`} onClick={() => setSatellite((s) => !s)} aria-pressed={satellite}><Layers size={16} /> {satellite ? "Street map" : "Satellite"}</button>
          </div>
          {drop && (
            <div className="map-drop" role="dialog" aria-label="Dropped pin">
              <button className="icon-btn" style={{ position: "absolute", top: 6, right: 6 }} aria-label="Remove pin" onClick={() => setDrop(null)}><X size={16} /></button>
              <div className="small muted">Dropped pin</div>
              <div style={{ fontWeight: 600, paddingRight: 24 }}>{drop.label}</div>
              <div className="small muted">{drop.lat.toFixed(5)}, {drop.lon.toFixed(5)}</div>
              <div className="row-flex" style={{ marginTop: 10, flexWrap: "wrap" }}>
                <Link className="btn sm primary" href={addHref(drop)}><Plus size={14} /> {investor ? "Add as property" : "This is my home"}</Link>
                {investor && <Link className="btn sm" href={`/app/crm-lead/new?${new URLSearchParams({ lead_name: drop.label })}`}>New lead</Link>}
              </div>
            </div>
          )}
        </div>

        <section className="ps-list" aria-label="Properties in view">
          <div className="ps-list-head">
            <div>
              <h1>{scope === "mine" ? "Your properties" : scope === "sale" ? "Homes for sale" : "Properties"}</h1>
              <div className="small muted">{features.length.toLocaleString()} in this map area{ungeocoded ? ` · ${ungeocoded} of yours without a location` : ""}</div>
            </div>
            <label className="row-flex small" style={{ gap: 6 }}>
              <SlidersHorizontal size={14} /> <span className="sr-only">Sort</span>
              <select className="input sm" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort properties">
                <option value="newest">Newest</option><option value="price_asc">Price (low to high)</option><option value="price_desc">Price (high to low)</option><option value="sqft">Largest</option>
              </select>
            </label>
          </div>
          {ungeocoded > 0 && <button className="btn sm" style={{ marginBottom: 12 }} disabled={busy} onClick={geocodeAll}><Crosshair size={14} /> {busy ? "Locating…" : `Locate ${ungeocoded} properties on the map`}</button>}
          {err && <ErrorBox error={err} />}
          {features.length === 0 ? (
            <div className="empty" style={{ padding: 32, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 10 }}>
              <MapPin size={28} />
              <h3>No properties in this area</h3>
              <p className="muted small">Zoom out, clear filters, or search an address. Right-click the map to drop a pin and add a property there.</p>
            </div>
          ) : (
            <div className="ps-grid">
              {sorted.map((f, i) => (
                <FragmentWithBanner key={f.id} show={i === 3}>
                  <div id={`pc-${f.id}`}>
                    <PropertyCard p={f.properties} on={sel === f.id} onHover={(h) => setHover(h ? f.id : null)} onOpen={() => { setSel(f.id); setOpen(f); }} />
                  </div>
                </FragmentWithBanner>
              ))}
            </div>
          )}
        </section>
      </div>
      {open && (
        <PropertyDrawer tenant={String(open.properties.listing_tenant ?? "")} item={open.properties.name} onClose={() => setOpen(null)}
          onShowOnMap={() => { map.current?.flyTo({ center: open.geometry.coordinates, zoom: 16 }); setOpen(null); }} />
      )}
    </div>
  );
}

function FragmentWithBanner({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <>
      {children}
      {show && (
        <Link href="/app/apply-loan" className="ps-banner" style={{ color: "var(--text)", textDecoration: "none" }}>
          <span className="ico"><Landmark size={18} /></span>
          <span style={{ flex: 1 }}><b>Compare loan rates</b><br /><span className="small muted">Get pre-qualified with Submarket lenders in minutes — no impact to your credit to see options.</span></span>
          <ArrowRight size={18} />
        </Link>
      )}
    </>
  );
}

function FilterPill({ label, value, onClear, children }: { label: string; value: string; onClear: () => void; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="fpill" ref={ref}>
      <button className={value ? "set" : ""} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {value || label} {value ? <X size={14} aria-label={`Clear ${label}`} onClick={(e) => { e.stopPropagation(); onClear(); }} /> : <ChevronDown size={14} />}
      </button>
      {open && <div className="fpill-pop" role="dialog" aria-label={label}><div className="small" style={{ fontWeight: 700, marginBottom: 10 }}>{label}</div>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function TypePicker({ value, onApply }: { value: string[]; onApply: (v: string[]) => void }) {
  const [v, setV] = useState(value);
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 14px" }}>
        {TYPES.map(([k, l]) => (
          <label key={k} className="row-flex small" style={{ gap: 8 }}>
            <input type="checkbox" checked={v.includes(k)} onChange={(e) => setV(e.target.checked ? [...v, k] : v.filter((x) => x !== k))} /> {l}
          </label>
        ))}
      </div>
      <div className="foot"><button className="link-btn small" onClick={() => setV([])}>Reset</button><button className="btn sm primary" onClick={() => onApply(v)}>Apply</button></div>
    </>
  );
}

function RangePicker({ unit, scale, lo, hi, presets, fmt, onApply }: { unit: string; scale: number; lo: string; hi: string; presets: number[]; fmt: (n: number) => string; onApply: (lo: string, hi: string) => void }) {
  const toUi = (s: string) => (s ? String(Math.round((Number(s) / scale) * 100) / 100) : "");
  const [a, setA] = useState(toUi(lo));
  const [b, setB] = useState(toUi(hi));
  const toQ = (s: string) => (s ? String(Math.round(Number(s) * scale)) : "");
  return (
    <>
      <div className="row2">
        <div className="field"><label htmlFor={`rp-lo-${unit}`}>Minimum ({unit})</label>
          <input id={`rp-lo-${unit}`} className="input" inputMode="decimal" list={`rp-l-${unit}`} value={a} onChange={(e) => setA(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="No min" /></div>
        <div className="field"><label htmlFor={`rp-hi-${unit}`}>Maximum ({unit})</label>
          <input id={`rp-hi-${unit}`} className="input" inputMode="decimal" list={`rp-l-${unit}`} value={b} onChange={(e) => setB(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="No max" /></div>
      </div>
      <datalist id={`rp-l-${unit}`}>{presets.map((p) => <option key={p} value={p}>{fmt(p)}</option>)}</datalist>
      <div className="foot"><button className="link-btn small" onClick={() => { setA(""); setB(""); }}>Reset</button><button className="btn sm primary" onClick={() => onApply(toQ(a), toQ(b))}>Apply</button></div>
    </>
  );
}

function BedsBaths({ beds, baths, onApply }: { beds: string; baths: string; onApply: (b: string, ba: string) => void }) {
  const [b, setB] = useState(beds);
  const [ba, setBa] = useState(baths);
  const Row = ({ label, v, set }: { label: string; v: string; set: (s: string) => void }) => (
    <div style={{ marginBottom: 12 }}>
      <div className="small muted" style={{ marginBottom: 6 }}>{label}</div>
      <div className="ps-scope" role="group" aria-label={label}>
        {["", "1", "2", "3", "4", "5"].map((n) => <button key={n} className={v === n ? "on" : ""} aria-pressed={v === n} onClick={() => set(n)}>{n ? `${n}+` : "Any"}</button>)}
      </div>
    </div>
  );
  return (
    <>
      <Row label="Bedrooms" v={b} set={setB} />
      <Row label="Bathrooms" v={ba} set={setBa} />
      <div className="foot"><button className="link-btn small" onClick={() => { setB(""); setBa(""); }}>Reset</button><button className="btn sm primary" onClick={() => onApply(b, ba)}>Apply</button></div>
    </>
  );
}

function AddressSearch({ onPick, center }: { onPick: (h: Hit) => void; center: () => { lat: number; lon: number } | undefined }) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (t.current) clearTimeout(t.current);
    if (text.trim().length < 3) { setHits([]); return; }
    t.current = setTimeout(async () => {
      const c = center();
      try {
        const r = await api<{ results: Hit[] }>(`/api/geo/geocode?text=${enc(text)}${c ? `&lat=${c.lat}&lon=${c.lon}` : ""}`);
        setHits(r.results); setErr(null); setOpen(true); setActive(0);
      } catch (e) { setErr((e as Error).message); setHits([]); setOpen(true); }
    }, 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const pick = (h: Hit) => { onPick(h); setText(h.label); setOpen(false); };
  return (
    <div className="map-geo" role="combobox" aria-expanded={open} aria-haspopup="listbox">
      <Search size={16} className="map-geo-ico" />
      <input className="input" placeholder="Address, city, ZIP or neighborhood" value={text} aria-label="Search address"
        onChange={(e) => setText(e.target.value)} onFocus={() => hits.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter" && hits[active]) pick(hits[active]);
          if (e.key === "Escape") setOpen(false);
        }} />
      {open && (err || hits.length > 0) && (
        <ul className="map-geo-list" role="listbox">
          {err && <li className="small" style={{ padding: 10, color: "var(--red)" }}>{err}</li>}
          {hits.map((h, i) => (
            <li key={`${h.label}-${i}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseDown={() => pick(h)}>
              <MapPin size={14} /> {h.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
