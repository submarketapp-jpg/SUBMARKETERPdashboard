"use client";
// Seller portal (homeowner shell → Sell). One screen per sidebar leaf:
//   /app/sell                Sell Property (overview, facts, listing)
//   /app/sell/condition      Condition assessment checklist
//   /app/sell/photos|video|documents   Media attached to the Item
//   /app/sell/valuation      Value, asking price, net proceeds
//   /app/sell/offers         Offers on your home (?tab=countered)
//   /app/sell/closing        Scheduled closings
//   /app/sell/deals          Contracts (?tab=contingencies|pending|closed)
// Every screen reads/writes the real Item / Contract DocTypes and app_offer.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Home, Camera, Video, FileText, ClipboardCheck, TrendingUp, HandCoins, CalendarDays, FileSignature, Check, Upload, Trash2, MapPin,
  Search, Plus, ChevronRight, CircleCheck, Circle, Tag, ArrowLeftRight, X,
} from "lucide-react";
import { api, wsSlug, useApi, invalidate, money0, useToast, ErrorBox, Loading, Empty, Modal, Pill, fmtDate, ago } from "@/components/ui";
import { CurrencyInput } from "@/components/desk/controls";
import { satUrl, estPayment, addressOf, pretty } from "@/components/property";

type Item = Record<string, unknown> & { name: string };
type FileRow = { id: string; file_name: string; content_type: string; size_bytes: number; created_at: string; url: string };
type Offer = {
  id: string; item_name: string; item_label: string | null; buyer_email: string; buyer_name: string | null; amount_cents: number; earnest_cents: number | null; financing: string;
  close_date: string | null; inspection_days: number | null; contingencies: string[]; message: string | null; status: string; counter_cents: number | null; counter_message: string | null;
  counter_close_date: string | null; contract_name: string | null; created_at: string; updated_at: string; expires_at?: string;
  events: { action: string; actor: string; amount_cents: number | null; note: string | null; created_at: string }[] | null;
};
type Deal = {
  name: string; party_full_name: string | null; party_name: string; status: string; fulfilment_status: string; start_date: string | null; end_date: string | null; property: string;
  sale_price_cents: number | null; earnest_money_cents: number | null; financing: string | null; item_name: string | null; address: string | null; city: string | null; state: string | null;
  lat: number | null; lon: number | null; checklist: { name: string; requirement: string; fulfilled: number; notes: string | null }[];
};

const TYPES: [string, string][] = [["single_family", "Single-family house"], ["townhouse", "Townhouse"], ["condo", "Condo"], ["duplex", "Duplex"], ["triplex", "Triplex"], ["quadplex", "Fourplex"], ["mobile_manufactured", "Manufactured home"], ["raw_land", "Land"], ["other", "Other"]];
const SECTIONS: { key: string; label: string; icon: ReactNode }[] = [
  { key: "", label: "Overview", icon: <Home size={15} /> },
  { key: "condition", label: "Condition", icon: <ClipboardCheck size={15} /> },
  { key: "photos", label: "Photos", icon: <Camera size={15} /> },
  { key: "video", label: "Video", icon: <Video size={15} /> },
  { key: "documents", label: "Documents", icon: <FileText size={15} /> },
  { key: "valuation", label: "Valuation", icon: <TrendingUp size={15} /> },
  { key: "offers", label: "Offers", icon: <HandCoins size={15} /> },
  { key: "closing", label: "Closing", icon: <CalendarDays size={15} /> },
  { key: "deals", label: "Deal management", icon: <FileSignature size={15} /> },
];
const enc = encodeURIComponent;

export default function HomeSale({ tab }: { tab: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const list = useApi<{ rows: Item[] }>("/api/doc/Item?item_type=property&sort=modified&dir=desc&limit=50");
  const props = list.data?.rows ?? [];
  const chosen = params.get("p") || props[0]?.name || "";
  const adding = params.get("add") === "1" || (list.data && props.length === 0);
  const item = useApi<{ doc: Item }>(chosen && !adding ? `/api/doc/Item/${enc(chosen)}` : null);
  const p = item.data?.doc;
  const q = (extra: Record<string, string> = {}) => {
    const s = new URLSearchParams({ ...(chosen ? { p: chosen } : {}), ...extra });
    return s.toString() ? `?${s}` : "";
  };
  const title = SECTIONS.find((s) => s.key === tab)?.label ?? "Overview";

  return (
    <div className="page hs">
      <header className="hs-head">
        <div style={{ minWidth: 0 }}>
          <div className="small muted">Sell · {tab ? title : "Sell property"}</div>
          <h1 className="h-page ellipsis" style={{ margin: 0 }}>{adding ? "Add your property" : p ? addressOf(p) : "Your home sale"}</h1>
        </div>
        {props.length > 0 && !adding && (
          <div className="row-flex" style={{ gap: 8 }}>
            {props.length > 1 && (
              <select className="input" aria-label="Property" value={chosen} onChange={(e) => router.replace(`/app/sell${tab ? `/${tab}` : ""}?p=${enc(e.target.value)}`)}>
                {props.map((x) => <option key={x.name} value={x.name}>{String(x.address || x.item_name)}</option>)}
              </select>
            )}
            <Link className="btn" href="/app/sell?add=1"><Plus size={15} /> Add property</Link>
          </div>
        )}
      </header>
      {!adding && (
        <nav className="hs-tabs" aria-label="Home sale sections">
          {SECTIONS.map((s) => (
            <Link key={s.key} href={`/app/sell${s.key ? `/${s.key}` : ""}${q()}`} className={tab === s.key ? "on" : ""} aria-current={tab === s.key ? "page" : undefined}>{s.icon} {s.label}</Link>
          ))}
        </nav>
      )}
      <ErrorBox error={list.error || item.error} />
      {list.loading && !list.data ? <Loading /> : adding ? (
        <AddProperty onDone={(name) => { invalidate("/api/doc/Item"); router.replace(`/app/sell?p=${enc(name)}`); }} />
      ) : !p ? <Loading /> : (
        <>
          {(tab === "" || !SECTIONS.some((s) => s.key === tab)) && <Overview p={p} reload={item.reload} q={q} />}
          {tab === "condition" && <Condition p={p} reload={item.reload} />}
          {tab === "photos" && <Media p={p} kind="image" />}
          {tab === "video" && <Media p={p} kind="video" />}
          {tab === "documents" && <Media p={p} kind="doc" />}
          {tab === "valuation" && <Valuation p={p} reload={item.reload} />}
          {tab === "offers" && <Offers item={p.name} countered={params.get("tab") === "countered"} focus={params.get("o")} q={q} />}
          {tab === "closing" && <Closing item={p.name} />}
          {tab === "deals" && <Deals item={p.name} view={params.get("tab") ?? ""} q={q} />}
        </>
      )}
    </div>
  );
}

// ── Add property ─────────────────────────────────────────────────────────
type Hit = { label: string; lat: number; lon: number; housenumber?: string; street?: string; city?: string; state?: string; postalcode?: string; county?: string };
function AddProperty({ onDone }: { onDone: (name: string) => void }) {
  const params = useSearchParams();
  const toast = useToast();
  const [hit, setHit] = useState<Hit | null>(() => {
    const lat = params.get("latitude"), lon = params.get("longitude");
    return lat && lon ? { label: [params.get("address"), params.get("city"), params.get("state")].filter(Boolean).join(", "), lat: Number(lat), lon: Number(lon), street: params.get("address") ?? undefined, city: params.get("city") ?? undefined, state: params.get("state") ?? undefined, postalcode: params.get("zip") ?? undefined, county: params.get("county") ?? undefined } : null;
  });
  const [f, setF] = useState<Record<string, string>>({ property_type: "single_family", beds: "", baths: "", sqft: "", year_built: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!hit) return setErr("Search and choose your address first");
    setBusy(true);
    setErr(null);
    try {
      const street = [hit.housenumber, hit.street].filter(Boolean).join(" ") || hit.label.split(",")[0];
      const num = (s: string) => (s ? Number(s) : null);
      const r = await api<{ doc: { name: string } }>("/api/doc/Item", {
        method: "POST",
        json: {
          item_code: `PROP-${Date.now().toString(36).toUpperCase()}`, item_name: street, item_type: "property", item_group: "Properties", stock_uom: "Nos", is_stock_item: 0,
          address: street, city: hit.city ?? null, state: hit.state ?? null, zip: hit.postalcode ?? null, county: hit.county ?? null, latitude: hit.lat, longitude: hit.lon,
          property_type: f.property_type, property_status: "off_market", beds: num(f.beds), baths: num(f.baths), sqft: num(f.sqft), year_built: num(f.year_built),
        },
      });
      toast("Property added");
      onDone(r.doc.name);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="hs-grid">
      <section className="card" style={{ padding: 20 }}>
        <ErrorBox error={err} />
        <div className="field"><label htmlFor="ap-addr">Property address<span className="req">*</span></label><AddressField id="ap-addr" onPick={setHit} initial={hit?.label ?? ""} /></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14, marginTop: 14 }}>
          <div className="field"><label htmlFor="ap-type">Property type</label>
            <select id="ap-type" className="input" value={f.property_type} onChange={(e) => setF({ ...f, property_type: e.target.value })}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="field"><label htmlFor="ap-yr">Year built</label><input id="ap-yr" className="input" inputMode="numeric" value={f.year_built} onChange={(e) => setF({ ...f, year_built: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></div>
          <div className="field"><label htmlFor="ap-bd">Bedrooms</label><input id="ap-bd" className="input" inputMode="numeric" value={f.beds} onChange={(e) => setF({ ...f, beds: e.target.value.replace(/\D/g, "") })} /></div>
          <div className="field"><label htmlFor="ap-ba">Bathrooms</label><input id="ap-ba" className="input" inputMode="decimal" value={f.baths} onChange={(e) => setF({ ...f, baths: e.target.value.replace(/[^0-9.]/g, "") })} /></div>
          <div className="field"><label htmlFor="ap-sq">Living area (sq ft)</label><input id="ap-sq" className="input" inputMode="numeric" value={f.sqft} onChange={(e) => setF({ ...f, sqft: e.target.value.replace(/\D/g, "") })} /></div>
        </div>
        <div className="row-flex" style={{ justifyContent: "flex-end", marginTop: 18 }}><button className="btn primary" disabled={busy} onClick={save}>Add property</button></div>
      </section>
      <aside className="card hs-sat">{hit ? <img src={satUrl(hit.lat, hit.lon, 560, 380, 0.001)} alt={`Aerial view of ${hit.label}`} /> : <div className="pc-thumb-empty" style={{ height: 300 }}><MapPin size={26} /><span className="small muted">Your home will appear here</span></div>}</aside>
    </div>
  );
}

function AddressField({ id, onPick, initial }: { id: string; onPick: (h: Hit) => void; initial: string }) {
  const [text, setText] = useState(initial);
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picked = useRef(initial);
  useEffect(() => {
    if (t.current) clearTimeout(t.current);
    if (text.trim().length < 4 || text === picked.current) { setHits([]); return; }
    t.current = setTimeout(async () => {
      try { const r = await api<{ results: Hit[] }>(`/api/geo/geocode?text=${enc(text)}`); setHits(r.results); setOpen(true); setActive(0); } catch { setHits([]); }
    }, 250);
  }, [text]);
  const pick = (h: Hit) => { picked.current = h.label; setText(h.label); setOpen(false); onPick(h); };
  return (
    <div className="map-geo" style={{ flex: "none" }}>
      <Search size={16} className="map-geo-ico" />
      <input id={id} className="input" role="combobox" aria-expanded={open} aria-autocomplete="list" placeholder="Start typing your street address" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter" && hits[active]) { e.preventDefault(); pick(hits[active]); }
        }} />
      {open && hits.length > 0 && (
        <ul className="map-geo-list" role="listbox">
          {hits.map((h, i) => <li key={`${h.label}-${i}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseDown={() => pick(h)}><MapPin size={14} /> {h.label}</li>)}
        </ul>
      )}
    </div>
  );
}

// ── Overview: hero, readiness, facts, listing ────────────────────────────
function useFiles(name: string) {
  return useApi<{ files: FileRow[] }>(`/api/files?doctype=Item&docname=${enc(name)}`);
}
function Overview({ p, reload, q }: { p: Item; reload: () => void; q: (e?: Record<string, string>) => string }) {
  const files = useFiles(p.name);
  const offers = useApi<{ offers: Offer[] }>(`/api/offers?side=seller&item=${enc(p.name)}`);
  const photos = (files.data?.files ?? []).filter((f) => f.content_type.startsWith("image/"));
  const cond = parseJson(p.condition_assessment);
  const open = (offers.data?.offers ?? []).filter((o) => ["submitted", "countered"].includes(o.status));
  const steps: [string, boolean, string][] = [
    ["Confirm home facts", Boolean(p.beds && p.baths && p.sqft), ""],
    ["Complete the condition checklist", Object.keys(cond.items ?? {}).length >= 6, "/condition"],
    ["Upload at least 5 photos", photos.length >= 5, "/photos"],
    ["Review your valuation and set a price", Boolean(p.list_price_cents), "/valuation"],
    ["List your home on Submarket", Boolean(p.listed_at), ""],
  ];
  const done = steps.filter((s) => s[1]).length;
  const hero = photos[0]?.url ?? (p.latitude != null ? satUrl(Number(p.latitude), Number(p.longitude), 900, 360, 0.0011) : null);
  return (
    <div className="hs-grid">
      <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
        <section className="card hs-hero">
          {hero ? <img src={hero} alt={`${photos[0] ? "Photo" : "Aerial view"} of ${addressOf(p)}`} /> : <div className="pc-thumb-empty" style={{ height: 260 }}><MapPin size={26} /></div>}
          <div className="hs-hero-bar">
            <div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{p.list_price_cents ? money0(p.list_price_cents) : p.estimated_value_cents ? `${money0(p.estimated_value_cents)} est.` : "No price yet"}</div>
              <div className="small muted">{[p.beds && `${p.beds} bd`, p.baths && `${p.baths} ba`, p.sqft && `${Number(p.sqft).toLocaleString()} sqft`, pretty(p.property_type)].filter(Boolean).join(" · ")}</div>
            </div>
            <Pill s={p.property_status === "under_contract" ? "Pending" : p.listed_at ? "Active" : String(p.property_status ?? "Draft")}>{p.property_status === "under_contract" ? "Under contract" : p.listed_at ? "Listed for sale" : pretty(p.property_status || "Not listed")}</Pill>
          </div>
        </section>
        <Facts p={p} reload={reload} />
      </div>
      <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
        <section className="card" style={{ padding: 18 }}>
          <div className="row-flex" style={{ justifyContent: "space-between" }}><h2 className="h-card">Get ready to sell</h2><span className="small muted">{done} of {steps.length}</span></div>
          <div className="hs-progress" aria-hidden><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
          <ol className="hs-steps">
            {steps.map(([l, ok, href]) => (
              <li key={l} className={ok ? "ok" : ""}>
                {ok ? <CircleCheck size={18} /> : <Circle size={18} />}
                {href && !ok ? <Link href={`/app/sell${href}${q()}`}>{l} <ChevronRight size={14} /></Link> : <span>{l}</span>}
              </li>
            ))}
          </ol>
        </section>
        <ListingPanel p={p} reload={reload} />
        <section className="card" style={{ padding: 18 }}>
          <div className="row-flex" style={{ justifyContent: "space-between" }}><h2 className="h-card">Offers</h2><Link className="link-btn small" href={`/app/sell/offers${q()}`}>See all</Link></div>
          {open.length === 0 ? <p className="small muted" style={{ margin: "8px 0 0" }}>{p.listed_at ? "No open offers yet. Buyers on Submarket can see your listing now." : "Offers appear here once your home is listed."}</p> : open.slice(0, 3).map((o) => (
            <Link key={o.id} className="row-flex pd-offer" style={{ marginTop: 8 }} href={`/app/sell/offers${q({ o: o.id })}`}>
              <span style={{ flex: 1 }}><b>{money0(o.status === "countered" ? o.counter_cents : o.amount_cents)}</b> <span className="small muted">· {o.buyer_name || o.buyer_email}</span></span>
              <Pill s={o.status}>{o.status === "countered" ? "Countered" : "New"}</Pill>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}

function parseJson(v: unknown): { items?: Record<string, string>; notes?: Record<string, string>; updated?: string } {
  if (!v) return {};
  if (typeof v === "object") return v as never;
  try { return JSON.parse(String(v)); } catch { return {}; }
}

function Facts({ p, reload }: { p: Item; reload: () => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<Record<string, unknown>>({});
  const [err, setErr] = useState<string | null>(null);
  const start = () => { setF({ property_type: p.property_type, beds: p.beds, baths: p.baths, sqft: p.sqft, lot_sqft: p.lot_sqft, year_built: p.year_built, hoa_dues: p.hoa_dues }); setEdit(true); };
  const save = async () => {
    try {
      const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
      await api(`/api/doc/Item/${enc(p.name)}`, { method: "PATCH", json: { property_type: f.property_type, beds: num(f.beds), baths: num(f.baths), sqft: num(f.sqft), lot_sqft: num(f.lot_sqft), year_built: num(f.year_built) } });
      toast("Home facts saved");
      setEdit(false);
      reload();
    } catch (e) { setErr((e as Error).message); }
  };
  const rows: [string, string, ReactNode][] = [
    ["property_type", "Property type", pretty(p.property_type) || "—"], ["beds", "Bedrooms", String(p.beds ?? "—")], ["baths", "Bathrooms", String(p.baths ?? "—")],
    ["sqft", "Living area (sq ft)", p.sqft ? Number(p.sqft).toLocaleString() : "—"], ["lot_sqft", "Lot size (sq ft)", p.lot_sqft ? Number(p.lot_sqft).toLocaleString() : "—"], ["year_built", "Year built", String(p.year_built ?? "—")],
  ];
  return (
    <section className="card" style={{ padding: 18 }}>
      <div className="row-flex" style={{ justifyContent: "space-between" }}>
        <h2 className="h-card">Home facts</h2>
        {edit ? <span className="row-flex"><button className="btn sm" onClick={() => setEdit(false)}>Cancel</button><button className="btn sm primary" onClick={save}>Save</button></span> : <button className="btn sm" onClick={start}>Edit</button>}
      </div>
      <ErrorBox error={err} />
      <dl className="hs-facts">
        {rows.map(([k, l, v]) => (
          <div key={k}>
            <dt>{l}</dt>
            <dd>{!edit ? v : k === "property_type" ? (
              <select className="input sm" aria-label={l} value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{TYPES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
            ) : <input className="input sm" aria-label={l} inputMode="decimal" value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^0-9.]/g, "") })} />}</dd>
          </div>
        ))}
      </dl>
      <div className="small muted">{addressOf(p)}{p.county ? ` · ${p.county} County` : ""}</div>
    </section>
  );
}

function ListingPanel({ p, reload }: { p: Item; reload: () => void }) {
  const toast = useToast();
  const [price, setPrice] = useState<unknown>(p.list_price_cents ?? p.estimated_value_cents ?? null);
  const [note, setNote] = useState(String(p.listing_note ?? ""));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (listed: boolean) => {
    setBusy(true); setErr(null);
    try {
      await api("/api/listing", { method: "POST", json: { item: p.name, listed, price_cents: price, note } });
      toast(listed ? (p.listed_at ? "Listing updated" : "Your home is listed on Submarket") : "Listing removed");
      invalidate("/api/geo");
      reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="card" style={{ padding: 18 }}>
      <h2 className="h-card"><Tag size={16} /> {p.listed_at ? "Your listing" : "List your home"}</h2>
      <ErrorBox error={err} />
      <div className="field" style={{ marginTop: 10 }}><label htmlFor="lp-price">Asking price</label><CurrencyInput id="lp-price" value={price} onChange={setPrice} />
        {p.estimated_value_cents ? <span className="desc">Estimated value {money0(p.estimated_value_cents)}</span> : null}</div>
      <div className="field" style={{ marginTop: 10 }}><label htmlFor="lp-note">Description for buyers</label><textarea id="lp-note" className="input textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Updated kitchen, fenced yard, quiet street…" /></div>
      <div className="row-flex" style={{ marginTop: 12, justifyContent: "space-between" }}>
        {p.listed_at ? <button className="btn" disabled={busy} onClick={() => go(false)}>Remove listing</button> : <span className="small muted">Buyers and investors on Submarket will see it on the map.</span>}
        <button className="btn primary" disabled={busy} onClick={() => go(true)}>{p.listed_at ? "Update listing" : "List for sale"}</button>
      </div>
      {p.listed_at ? <div className="small muted" style={{ marginTop: 8 }}>Listed {fmtDate(p.listed_at)}</div> : null}
    </section>
  );
}

// ── Condition assessment ─────────────────────────────────────────────────
const CONDITION_AREAS: [string, string][] = [
  ["roof", "Roof"], ["hvac", "Heating & cooling"], ["plumbing", "Plumbing"], ["electrical", "Electrical"], ["foundation", "Foundation & structure"], ["water_heater", "Water heater"],
  ["kitchen", "Kitchen"], ["baths", "Bathrooms"], ["flooring", "Flooring"], ["windows", "Windows & doors"], ["exterior", "Exterior & siding"], ["landscaping", "Yard & landscaping"],
];
function Condition({ p, reload }: { p: Item; reload: () => void }) {
  const toast = useToast();
  const init = parseJson(p.condition_assessment);
  const [items, setItems] = useState<Record<string, string>>(init.items ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(init.notes ?? {});
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    try {
      const repairs = Object.values(items).filter((v) => v === "needs_work").length;
      await api(`/api/doc/Item/${enc(p.name)}`, { method: "PATCH", json: { condition_assessment: JSON.stringify({ items, notes, updated: new Date().toISOString(), repairs }) } });
      toast("Condition assessment saved");
      reload();
    } catch (e) { setErr((e as Error).message); }
  };
  const done = Object.keys(items).length;
  return (
    <section className="card" style={{ padding: 0 }}>
      <div className="row-flex" style={{ justifyContent: "space-between", padding: "16px 18px", borderBottom: "1px solid var(--line-soft)" }}>
        <div><h2 className="h-card">Condition checklist</h2><div className="small muted">Rate each area honestly — buyers see a summary, and it shapes your valuation. {done} of {CONDITION_AREAS.length} rated.</div></div>
        <button className="btn primary" onClick={save}>Save assessment</button>
      </div>
      <ErrorBox error={err} />
      <table className="tbl">
        <thead><tr><th>Area</th><th>Condition</th><th>Notes</th></tr></thead>
        <tbody>
          {CONDITION_AREAS.map(([k, l]) => (
            <tr key={k}>
              <td style={{ fontWeight: 500 }}>{l}</td>
              <td>
                <div className="ps-scope" role="radiogroup" aria-label={`${l} condition`}>
                  {[["good", "Good"], ["fair", "Fair"], ["needs_work", "Needs work"]].map(([v, t]) => <button key={v} role="radio" aria-checked={items[k] === v} className={items[k] === v ? "on" : ""} onClick={() => setItems({ ...items, [k]: v })}>{t}</button>)}
                </div>
              </td>
              <td style={{ width: "40%" }}><input className="input sm" style={{ width: "100%" }} aria-label={`${l} notes`} value={notes[k] ?? ""} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} placeholder="Age, recent work, known issues" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {init.updated && <div className="small muted" style={{ padding: "10px 18px" }}>Last saved {ago(init.updated)}</div>}
    </section>
  );
}

// ── Photos / Video / Documents ───────────────────────────────────────────
function Media({ p, kind }: { p: Item; kind: "image" | "video" | "doc" }) {
  const toast = useToast();
  const files = useFiles(p.name);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [view, setView] = useState<FileRow | null>(null);
  const match = (f: FileRow) => (kind === "image" ? f.content_type.startsWith("image/") : kind === "video" ? f.content_type.startsWith("video/") : !f.content_type.startsWith("image/") && !f.content_type.startsWith("video/"));
  const rows = (files.data?.files ?? []).filter(match);
  const accept = kind === "image" ? "image/*" : kind === "video" ? "video/*" : ".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,image/*";
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(list)) {
        const fd = new FormData();
        fd.append("file", file); fd.append("doctype", "Item"); fd.append("docname", p.name);
        const r = await fetch(`/api/files`, { method: "POST", body: fd, headers: wsSlug() ? { "x-workspace": wsSlug() } : {} });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Upload failed (${r.status})`);
      }
      toast(`${list.length} file${list.length > 1 ? "s" : ""} uploaded`);
      files.reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const remove = async (f: FileRow) => {
    if (!confirm(`Delete ${f.file_name}?`)) return;
    await api(`/api/files?id=${f.id}`, { method: "DELETE" });
    files.reload();
  };
  const label = kind === "image" ? "photos" : kind === "video" ? "video" : "documents";
  const hint = kind === "image" ? "JPG or PNG up to 10 MB each. Bright, level shots of every room, the front and the yard sell homes faster." : kind === "video" ? "MP4 or MOV up to 50 MB. A 1–2 minute walkthrough works best." : "Disclosures, survey, HOA documents, permits, utility bills, inspection reports — PDF, Word or Excel up to 10 MB.";
  return (
    <section className="card" style={{ padding: 18 }}>
      <div className={`hs-drop ${drag ? "on" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
        <Upload size={22} />
        <div><b>Drag {label} here</b> or <button className="link-btn" onClick={() => input.current?.click()} disabled={busy}>{busy ? "uploading…" : "browse your device"}</button></div>
        <div className="small muted">{hint}</div>
        <input ref={input} type="file" hidden multiple={kind !== "video"} accept={accept} onChange={(e) => upload(e.target.files)} />
      </div>
      <ErrorBox error={files.error} />
      {rows.length === 0 ? <p className="small muted" style={{ marginTop: 14 }}>No {label} yet.</p> : kind === "doc" ? (
        <table className="tbl" style={{ marginTop: 14 }}>
          <thead><tr><th>Name</th><th>Size</th><th>Uploaded</th><th /></tr></thead>
          <tbody>{rows.map((f) => (
            <tr key={f.id}><td><a href={f.url} target="_blank" rel="noreferrer"><FileText size={14} /> {f.file_name}</a></td><td>{(f.size_bytes / 1024).toFixed(0)} KB</td><td>{fmtDate(f.created_at)}</td>
              <td className="r"><button className="icon-btn" aria-label={`Delete ${f.file_name}`} onClick={() => remove(f)}><Trash2 size={15} /></button></td></tr>
          ))}</tbody>
        </table>
      ) : (
        <div className="hs-media">
          {rows.map((f, i) => (
            <figure key={f.id}>
              {kind === "image" ? <button className="hs-media-btn" onClick={() => setView(f)} aria-label={`View ${f.file_name}`}><img src={f.url} alt={f.file_name} loading="lazy" /></button> : <video src={f.url} controls preload="metadata" />}
              <figcaption><span className="ellipsis">{i === 0 && kind === "image" ? "Cover photo" : f.file_name}</span><button className="icon-btn" aria-label={`Delete ${f.file_name}`} onClick={() => remove(f)}><Trash2 size={14} /></button></figcaption>
            </figure>
          ))}
        </div>
      )}
      {view && <Modal title={view.file_name} onClose={() => setView(null)}><img src={view.url} alt={view.file_name} style={{ width: "100%", borderRadius: 6 }} /></Modal>}
    </section>
  );
}

// ── Valuation & net proceeds ─────────────────────────────────────────────
function Valuation({ p, reload }: { p: Item; reload: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<Record<string, unknown>>({ estimated_value_cents: p.estimated_value_cents, list_price_cents: p.list_price_cents, mortgage_balance_cents: p.mortgage_balance_cents });
  const [agent, setAgent] = useState(0);
  const price = Number(v.list_price_cents || v.estimated_value_cents || 0);
  const payoff = Number(v.mortgage_balance_cents || 0);
  const closing = Math.round(price * 0.015);
  const comm = Math.round(price * (agent / 100));
  const net = price - payoff - closing - comm;
  const cond = parseJson(p.condition_assessment);
  const repairs = Object.values(cond.items ?? {}).filter((x) => x === "needs_work").length;
  const save = async () => {
    try { await api(`/api/doc/Item/${enc(p.name)}`, { method: "PATCH", json: v }); toast("Valuation saved"); reload(); } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="hs-grid">
      <section className="card" style={{ padding: 18 }}>
        <div className="row-flex" style={{ justifyContent: "space-between" }}><h2 className="h-card">Your numbers</h2><button className="btn primary sm" onClick={save}>Save</button></div>
        <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
          <div className="field"><label htmlFor="v-est">Estimated market value</label><CurrencyInput id="v-est" value={v.estimated_value_cents} onChange={(x) => setV({ ...v, estimated_value_cents: x })} /><span className="desc">Your best estimate, an appraisal, or a broker opinion of value.</span></div>
          <div className="field"><label htmlFor="v-list">Asking price</label><CurrencyInput id="v-list" value={v.list_price_cents} onChange={(x) => setV({ ...v, list_price_cents: x })} /></div>
          <div className="field"><label htmlFor="v-mort">Mortgage payoff</label><CurrencyInput id="v-mort" value={v.mortgage_balance_cents} onChange={(x) => setV({ ...v, mortgage_balance_cents: x })} /><span className="desc">Private — never shown to buyers.</span></div>
          <div className="field"><label htmlFor="v-agent">Agent commission you plan to pay (%)</label><input id="v-agent" className="input" type="number" min={0} max={10} step={0.25} value={agent} onChange={(e) => setAgent(Number(e.target.value))} /></div>
        </div>
        <div className="row-flex" style={{ marginTop: 14, gap: 8 }}>
          <Link className="btn sm" href={`/app/calculators?tab=flip&price=${price / 100}`}>Open calculators</Link>
          <Link className="btn sm" href="/app/messages?new=1&subject=Valuation%20request">Request a broker opinion</Link>
        </div>
      </section>
      <section className="card" style={{ padding: 18 }}>
        <h2 className="h-card">Estimated net proceeds</h2>
        <div style={{ fontSize: 30, fontWeight: 700, margin: "8px 0 4px", color: net < 0 ? "var(--red)" : undefined }}>{price ? money0(net) : "—"}</div>
        <div className="small muted">What you could walk away with at closing</div>
        <dl className="pd-dl" style={{ marginTop: 14 }}>
          <dt>Sale price</dt><dd>{money0(price)}</dd>
          <dt>Mortgage payoff</dt><dd>− {money0(payoff)}</dd>
          <dt>Seller closing costs (est. 1.5%)</dt><dd>− {money0(closing)}</dd>
          <dt>Agent commission ({agent}%)</dt><dd>− {money0(comm)}</dd>
          <dt style={{ fontWeight: 700 }}>Net proceeds</dt><dd style={{ fontWeight: 700 }}>{money0(net)}</dd>
        </dl>
        {repairs > 0 && <p className="small" style={{ background: "#fef3c7", padding: "8px 10px", borderRadius: 6 }}>{repairs} area{repairs > 1 ? "s" : ""} marked “needs work” in your condition checklist. Buyers usually price repairs into their offers.</p>}
        {price > 0 && <p className="small muted">A buyer putting 20% down would pay about {money0(estPayment(price).total)}/mo at today’s rates.</p>}
      </section>
    </div>
  );
}

// ── Offers ───────────────────────────────────────────────────────────────
const OFFER_TABS: [string, string][] = [["open", "Open"], ["countered", "Countered"], ["accepted", "Accepted"], ["closed", "Declined & withdrawn"]];
export function offerBucket(o: Offer) {
  return o.status === "submitted" ? "open" : o.status === "countered" ? "countered" : o.status === "accepted" ? "accepted" : "closed";
}
function Offers({ item, countered, focus, q }: { item: string; countered: boolean; focus: string | null; q: (e?: Record<string, string>) => string }) {
  const d = useApi<{ offers: Offer[]; contingencies: Record<string, string> }>(`/api/offers?side=seller&item=${enc(item)}`);
  const [tab, setTab] = useState(countered ? "countered" : "open");
  useEffect(() => setTab(countered ? "countered" : "open"), [countered]);
  const [sel, setSel] = useState<string | null>(focus);
  const all = d.data?.offers ?? [];
  useEffect(() => { if (focus) { const o = all.find((x) => x.id === focus); if (o) setTab(offerBucket(o)); setSel(focus); } }, [focus, all.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = all.filter((o) => offerBucket(o) === tab);
  const cur = all.find((o) => o.id === sel) ?? null;
  return (
    <section className="card" style={{ padding: 0 }}>
      <div className="seg-tabs" role="tablist">
        {OFFER_TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} <span className="muted">{all.filter((o) => offerBucket(o) === k).length}</span></button>)}
      </div>
      <ErrorBox error={d.error} />
      {d.loading && !d.data ? <Loading /> : rows.length === 0 ? (
        <Empty icon={<HandCoins size={26} />} title={tab === "open" ? "No open offers" : "Nothing here yet"} text={tab === "open" ? "When a buyer makes an offer you'll get a notification and it will appear here." : undefined} />
      ) : (
        <table className="tbl">
          <thead><tr><th>Buyer</th><th className="r">Offer</th><th>Financing</th><th>Contingencies</th><th>Close by</th><th>Status</th><th>Received</th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className="clickable" onClick={() => setSel(o.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setSel(o.id)}>
                <td style={{ fontWeight: 500 }}>{o.buyer_name || o.buyer_email}</td>
                <td className="r"><b>{money0(o.amount_cents)}</b>{o.counter_cents ? <div className="small muted">Your counter {money0(o.counter_cents)}</div> : null}</td>
                <td>{pretty(o.financing)}</td>
                <td className="small">{o.contingencies.length ? o.contingencies.map((c) => pretty(c)).join(", ") : "None"}</td>
                <td>{fmtDate(o.counter_close_date ?? o.close_date)}</td>
                <td><Pill s={o.status}>{pretty(o.status)}</Pill></td>
                <td className="small muted">{ago(o.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {cur && <OfferDrawer o={cur} side="seller" labels={d.data?.contingencies ?? {}} onClose={() => setSel(null)} onChange={() => { d.reload(); invalidate("/api/deals"); }} dealHref={`/app/sell/deals${q()}`} />}
    </section>
  );
}

export function OfferDrawer({ o, side, labels, onClose, onChange, dealHref }: { o: Offer; side: "seller" | "buyer"; labels: Record<string, string>; onClose: () => void; onChange: () => void; dealHref?: string }) {
  const toast = useToast();
  const [mode, setMode] = useState<"" | "counter" | "revise">("");
  const [amt, setAmt] = useState<unknown>(o.counter_cents ?? o.amount_cents);
  const [msg, setMsg] = useState("");
  const [close, setClose] = useState(o.counter_close_date ?? o.close_date ?? "");
  const [err, setErr] = useState<string | null>(null);
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setErr(null);
    try {
      const r = await api<{ status: string; contract?: string }>(`/api/offers/${o.id}`, { method: "PATCH", json: { action, ...extra } });
      toast(r.status === "accepted" ? "Offer accepted — a purchase contract was created" : `Offer ${r.status}`);
      setMode("");
      onChange();
    } catch (e) { setErr((e as Error).message); }
  };
  const open = ["submitted", "countered"].includes(o.status);
  const sellerTurn = side === "seller" && o.status === "submitted";
  const buyerTurn = side === "buyer" && o.status === "countered";
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Offer details">
        <div className="drawer-head">
          <div><div className="small muted">{side === "seller" ? `Offer from ${o.buyer_name || o.buyer_email}` : "Your offer"}</div><h2>{o.item_label ?? o.item_name}</h2></div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="drawer-body">
          <ErrorBox error={err} />
          <div className="row-flex" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <div><div className="small muted">Offer price</div><div style={{ fontSize: 28, fontWeight: 700 }}>{money0(o.amount_cents)}</div></div>
            <Pill s={o.status}>{pretty(o.status)}</Pill>
          </div>
          {o.counter_cents ? <div className="hs-counter"><ArrowLeftRight size={15} /> Seller countered at <b>{money0(o.counter_cents)}</b>{o.counter_close_date ? `, closing ${fmtDate(o.counter_close_date)}` : ""}{o.counter_message ? <div className="small" style={{ marginTop: 4 }}>“{o.counter_message}”</div> : null}</div> : null}
          <dl className="pd-dl" style={{ marginTop: 14 }}>
            <dt>Financing</dt><dd>{pretty(o.financing)}</dd>
            <dt>Earnest money</dt><dd>{o.earnest_cents ? money0(o.earnest_cents) : "—"}</dd>
            <dt>Target closing</dt><dd>{fmtDate(o.close_date)}</dd>
            <dt>Inspection period</dt><dd>{o.inspection_days ? `${o.inspection_days} days` : "—"}</dd>
            {o.expires_at && open ? <><dt>Respond by</dt><dd>{fmtDate(o.expires_at)}</dd></> : null}
          </dl>
          <div className="pd-sec"><h3>Contingencies</h3>{o.contingencies.length ? <ul className="hs-list">{o.contingencies.map((c) => <li key={c}><Check size={14} /> {labels[c] ?? pretty(c)}</li>)}</ul> : <p className="small muted">No contingencies — a strong, clean offer.</p>}</div>
          {o.message && <div className="pd-sec"><h3>Message</h3><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{o.message}</p></div>}
          {mode && (
            <div className="pd-sec">
              <h3>{mode === "counter" ? "Counter this offer" : "Revise your offer"}</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field"><label htmlFor="od-amt">Price</label><CurrencyInput id="od-amt" value={amt} onChange={setAmt} /></div>
                <div className="field"><label htmlFor="od-close">Closing date</label><input id="od-close" type="date" className="input" value={close} onChange={(e) => setClose(e.target.value)} /></div>
              </div>
              <div className="field" style={{ marginTop: 10 }}><label htmlFor="od-msg">Message</label><textarea id="od-msg" className="input textarea" rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} /></div>
              <div className="row-flex" style={{ justifyContent: "flex-end", marginTop: 10 }}><button className="btn" onClick={() => setMode("")}>Cancel</button><button className="btn primary" onClick={() => act(mode, { amount_cents: amt, message: msg || null, close_date: close || null })}>Send {mode === "counter" ? "counter" : "revision"}</button></div>
            </div>
          )}
          <div className="pd-sec">
            <h3>Activity</h3>
            <ol className="timeline">
              {(o.events ?? []).map((e, i) => <li key={i}><b>{pretty(e.action)}</b>{e.amount_cents ? ` · ${money0(e.amount_cents)}` : ""} <span className="small muted">by {e.actor} · {ago(e.created_at)}</span>{e.note ? <div className="small">{e.note}</div> : null}</li>)}
            </ol>
          </div>
        </div>
        <div className="drawer-foot">
          {o.status === "accepted" && dealHref && <Link className="btn primary" href={dealHref}><FileSignature size={15} /> Open contract</Link>}
          {sellerTurn && !mode && <><button className="btn" onClick={() => act("decline")}>Decline</button><button className="btn" onClick={() => setMode("counter")}>Counter</button><button className="btn primary" onClick={() => act("accept")}>Accept offer</button></>}
          {side === "seller" && o.status === "countered" && <span className="small muted">Waiting for the buyer to respond to your counter.</span>}
          {buyerTurn && !mode && <><button className="btn" onClick={() => setMode("revise")}>Revise</button><button className="btn primary" onClick={() => act("accept")}>Accept counter</button></>}
          {side === "buyer" && open && !mode && <button className="btn ghost" onClick={() => act("withdraw")}>Withdraw</button>}
        </div>
      </aside>
    </>
  );
}

// ── Closing schedule ─────────────────────────────────────────────────────
function useDeals(item: string) {
  return useApi<{ deals: Deal[] }>(`/api/deals?item=${enc(item)}`);
}
function Closing({ item }: { item: string }) {
  const d = useDeals(item);
  const toast = useToast();
  const deals = (d.data?.deals ?? []).filter((x) => x.status !== "Cancelled");
  const setDate = async (k: string, end_date: string) => {
    try { await api("/api/deals", { method: "PATCH", json: { contract: k, end_date } }); toast("Closing date updated"); d.reload(); } catch (e) { toast((e as Error).message, "error"); }
  };
  if (d.loading && !d.data) return <Loading />;
  if (!deals.length) return <section className="card"><Empty icon={<CalendarDays size={26} />} title="No closing scheduled" text="Accept an offer and a closing appears here with every step to the finish line." /></section>;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {deals.map((k) => {
        const days = k.end_date ? Math.ceil((new Date(k.end_date).getTime() - Date.now()) / 864e5) : null;
        const done = k.checklist.filter((r) => r.fulfilled).length;
        return (
          <section key={k.name} className="card" style={{ padding: 18 }}>
            <div className="row-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <div className="small muted">Closing with {k.party_full_name || k.party_name}</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{k.end_date ? fmtDate(k.end_date) : "Date not set"}</div>
                <div className="small muted">{days == null ? "" : days > 0 ? `${days} days to go` : days === 0 ? "Today" : `${-days} days ago`} · {money0(k.sale_price_cents)} · {pretty(k.financing)}</div>
              </div>
              <label className="field" style={{ minWidth: 180 }}><span className="field-label">Change closing date</span><input type="date" className="input" defaultValue={k.end_date?.slice(0, 10) ?? ""} onBlur={(e) => e.target.value && e.target.value !== k.end_date?.slice(0, 10) && setDate(k.name, e.target.value)} /></label>
            </div>
            <div className="hs-progress" style={{ marginTop: 12 }} aria-label={`${done} of ${k.checklist.length} steps complete`}><i style={{ width: `${k.checklist.length ? (done / k.checklist.length) * 100 : 0}%` }} /></div>
            <ol className="hs-timeline">
              {k.checklist.map((r) => <li key={r.name} className={r.fulfilled ? "ok" : ""}>{r.fulfilled ? <CircleCheck size={16} /> : <Circle size={16} />} {r.requirement}</li>)}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

// ── Deal management: contracts / contingencies / pending / closed ────────
const CONT_WORDS = ["contingency", "inspection", "appraisal", "financing", "title", "hoa", "insurab", "sale of buyer"];
function Deals({ item, view, q }: { item: string; view: string; q: (e?: Record<string, string>) => string }) {
  const d = useDeals(item);
  const toast = useToast();
  const all = d.data?.deals ?? [];
  const rows = useMemo(() => all.filter((k) => view === "pending" ? k.fulfilment_status !== "Fulfilled" && k.status !== "Cancelled" : view === "closed" ? k.fulfilment_status === "Fulfilled" : true), [all, view]);
  const tick = async (k: string, row: string, fulfilled: boolean) => {
    try { await api("/api/deals", { method: "PATCH", json: { contract: k, row, fulfilled } }); d.reload(); invalidate("/api/doc/Item"); } catch (e) { toast((e as Error).message, "error"); }
  };
  const setStatus = async (k: string, status: string) => {
    if (status === "Cancelled" && !confirm("Cancel this contract? The property goes back on the market.")) return;
    try { await api("/api/deals", { method: "PATCH", json: { contract: k, status } }); toast(status === "Active" ? "Contract marked signed" : "Contract cancelled"); d.reload(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const tabs: [string, string][] = [["", "Contracts"], ["contingencies", "Contingencies"], ["pending", "Pending"], ["closed", "Closed"]];
  return (
    <section className="card" style={{ padding: 0 }}>
      <div className="seg-tabs" role="tablist">
        {tabs.map(([k, l]) => <Link key={k} role="tab" aria-selected={view === k} className={view === k ? "on" : ""} href={`/app/sell/deals${q(k ? { tab: k } : {})}`}>{l}</Link>)}
      </div>
      <ErrorBox error={d.error} />
      {d.loading && !d.data ? <Loading /> : rows.length === 0 ? (
        <Empty icon={<FileSignature size={26} />} title={view === "closed" ? "No closed sales yet" : "No contracts yet"} text="Accepting an offer creates a purchase contract with a checklist of everything needed to close." />
      ) : rows.map((k) => {
        const list = view === "contingencies" ? k.checklist.filter((r) => CONT_WORDS.some((w) => r.requirement.toLowerCase().includes(w))) : k.checklist;
        return (
          <div key={k.name} className="hs-deal">
            <div className="row-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{k.name} · {k.party_full_name || k.party_name}</div>
                <div className="small muted">{money0(k.sale_price_cents)} · {pretty(k.financing)}{k.earnest_money_cents ? ` · ${money0(k.earnest_money_cents)} earnest` : ""} · closing {fmtDate(k.end_date)}</div>
              </div>
              <div className="row-flex" style={{ gap: 6 }}>
                <Pill s={k.status}>{k.status === "Unsigned" ? "Awaiting signatures" : k.status}</Pill>
                <Pill s={k.fulfilment_status}>{k.fulfilment_status}</Pill>
                {k.status === "Unsigned" && <button className="btn sm" onClick={() => setStatus(k.name, "Active")}>Mark signed</button>}
                {k.status !== "Cancelled" && k.fulfilment_status !== "Fulfilled" && <button className="btn sm ghost" onClick={() => setStatus(k.name, "Cancelled")}>Cancel</button>}
                <Link className="btn sm" href={`/app/contract/${enc(k.name)}`}>Open</Link>
              </div>
            </div>
            <ul className="hs-check">
              {list.map((r) => (
                <li key={r.name}><label className="row-flex" style={{ gap: 10 }}>
                  <input type="checkbox" checked={!!r.fulfilled} disabled={k.status === "Cancelled"} onChange={(e) => tick(k.name, r.name, e.target.checked)} />
                  <span style={{ textDecoration: r.fulfilled ? "line-through" : undefined, color: r.fulfilled ? "var(--muted)" : undefined }}>{r.requirement}</span>
                </label></li>
              ))}
              {list.length === 0 && <li className="small muted">No contingencies on this contract.</li>}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
