"use client";
// Property building blocks shared by the map, the dashboards and the seller
// portal: satellite thumbnail, property card, the smart drawer (details,
// photos, payment estimate, actions) and the offer form.
import Link from "next/link";
import { useState } from "react";
import { BedDouble, Bath, Ruler, Trees, MapPin, X, HandCoins, Calculator, FileSignature, ExternalLink, Landmark, Tag, CalendarDays } from "lucide-react";
import { api, useApi, money0, useToast, ErrorBox, Modal, Pill, fmtDate, ago } from "@/components/ui";
import { CurrencyInput } from "@/components/desk/controls";

export type PropRow = Record<string, unknown> & {
  name: string; listing_tenant?: string; mine?: boolean; photo?: string | null;
  lat?: number; lon?: number;
};

export const STATUS: Record<string, { label: string; color: string }> = {
  active: { label: "For sale", color: "#15803d" },
  coming_soon: { label: "Coming soon", color: "#1d6fd8" },
  under_contract: { label: "Under contract", color: "#b45309" },
  off_market: { label: "Off market", color: "#57534e" },
  sold: { label: "Sold", color: "#b91c1c" },
};
export const DISTRESS: Record<string, string> = {
  pre_foreclosure: "Pre-foreclosure", vacant: "Vacant", high_equity: "High equity", auction: "Auction", reo: "Bank owned",
  lien: "Liens", price_drop: "Price drop", eviction: "Eviction", probate: "Probate", tax_delinquent: "Tax delinquent",
};
export const pretty = (s: unknown) => String(s ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Esri World Imagery export — a real aerial photo of the parcel. */
export function satUrl(lat: number, lon: number, w = 480, h = 300, span = 0.0016) {
  const dy = span * (h / w);
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${lon - span},${lat - dy},${lon + span},${lat + dy}&bboxSR=4326&imageSR=3857&size=${w},${h}&format=jpg&f=image`;
}

/** Monthly principal + interest at 20% down, 30-year fixed, plus 1.2% tax and 0.35% insurance. */
export function estPayment(priceCents: number, rate = 0.07) {
  const loan = priceCents * 0.8;
  const r = rate / 12;
  const n = 360;
  const pi = (loan * r) / (1 - Math.pow(1 + r, -n));
  const tax = (priceCents * 0.012) / 12;
  const ins = (priceCents * 0.0035) / 12;
  return { total: Math.round(pi + tax + ins), pi: Math.round(pi), tax: Math.round(tax), ins: Math.round(ins), loan: Math.round(loan), rate };
}

export function addressOf(p: PropRow) {
  return [p.address || p.item_name, p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}
const priceOf = (p: PropRow) => Number(p.list_price_cents || p.estimated_value_cents || 0);

export function PropertyThumb({ p, h = 150 }: { p: PropRow; h?: number }) {
  const src = p.photo ? String(p.photo) : p.lat != null && p.lon != null ? satUrl(Number(p.lat), Number(p.lon)) : null;
  return (
    <div className="pc-thumb" style={{ height: h }}>
      {src ? <img src={src} alt={`Aerial view of ${addressOf(p)}`} loading="lazy" /> : <div className="pc-thumb-empty"><MapPin size={22} /></div>}
    </div>
  );
}

export function PropertyCard({ p, on, onOpen, onHover }: { p: PropRow; on?: boolean; onOpen: () => void; onHover?: (h: boolean) => void }) {
  const st = STATUS[String(p.property_status)];
  const price = priceOf(p);
  const flags = (Array.isArray(p.distress_flags) ? p.distress_flags : []) as string[];
  return (
    <article className={`pc ${on ? "on" : ""}`} tabIndex={0} role="button" aria-label={`${addressOf(p)}${price ? `, ${money0(price)}` : ""}`}
      onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      onMouseEnter={() => onHover?.(true)} onMouseLeave={() => onHover?.(false)}>
      <div style={{ position: "relative" }}>
        <PropertyThumb p={p} />
        <div className="pc-badges">
          {p.listed_at ? <span className="pc-badge dark">{p.mine ? "Your listing" : "For sale"}</span> : st ? <span className="pc-badge">{st.label}</span> : null}
          {flags.slice(0, 1).map((f) => <span key={f} className="pc-badge warn">{DISTRESS[f] ?? pretty(f)}</span>)}
          {p.mine && !p.listed_at ? <span className="pc-badge">Your record</span> : null}
        </div>
      </div>
      <div className="pc-body">
        <div className="pc-price">{price ? money0(price) : "Price not set"}{!p.list_price_cents && p.estimated_value_cents ? <span className="small muted"> est.</span> : null}</div>
        {price > 0 && <div className="small muted">Est. {money0(estPayment(price).total)}/mo</div>}
        <div className="pc-facts">
          {p.beds != null && <span><BedDouble size={14} /> {String(p.beds)} bd</span>}
          {p.baths != null && <span><Bath size={14} /> {String(p.baths)} ba</span>}
          {p.sqft != null && <span><Ruler size={14} /> {Number(p.sqft).toLocaleString()} sqft</span>}
          {p.lot_sqft != null && <span><Trees size={14} /> {(Number(p.lot_sqft) / 43560).toFixed(2)} ac</span>}
        </div>
        <div className="pc-addr ellipsis">{addressOf(p)}</div>
        {p.property_type ? <div className="small muted">{pretty(p.property_type)}</div> : null}
      </div>
    </article>
  );
}

// ── Smart drawer ─────────────────────────────────────────────────────────
type Listing = { property: PropRow & { listing_tenant: string; mine: boolean }; files: { id: string; file_name: string; content_type: string; url: string }[]; offers: { id: string; amount_cents: number; status: string; counter_cents: number | null; created_at: string }[] };

export function PropertyDrawer({ tenant, item, onClose, onShowOnMap }: { tenant?: string; item: string; onClose: () => void; onShowOnMap?: () => void }) {
  const d = useApi<Listing>(`/api/listing?item=${encodeURIComponent(item)}${tenant ? `&tenant=${tenant}` : ""}`);
  const [offer, setOffer] = useState(false);
  const p = d.data?.property;
  const price = p ? priceOf(p) : 0;
  const pay = price ? estPayment(price) : null;
  const photos = (d.data?.files ?? []).filter((f) => f.content_type.startsWith("image/"));
  const videos = (d.data?.files ?? []).filter((f) => f.content_type.startsWith("video/"));
  const [hero, setHero] = useState(0);
  const enc = encodeURIComponent;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer wide prop-drawer" role="dialog" aria-label="Property details">
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <div className="small muted">{p?.mine ? (p.listed_at ? "Your listing" : "Your property") : "Listed on Submarket"}</div>
            <h2 className="ellipsis" style={{ margin: 0, fontSize: 18 }}>{p ? addressOf(p) : "Loading…"}</h2>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="drawer-body" style={{ padding: 0 }}>
          <ErrorBox error={d.error} />
          {p && (
            <>
              <div className="pd-hero">
                {photos.length ? <img src={photos[hero]?.url} alt={`Photo ${hero + 1} of ${addressOf(p)}`} /> : p.lat != null ? <img src={satUrl(Number(p.lat), Number(p.lon), 720, 380, 0.0012)} alt={`Aerial view of ${addressOf(p)}`} /> : null}
                {photos.length > 1 && (
                  <div className="pd-thumbs">
                    {photos.map((f, i) => <button key={f.id} className={i === hero ? "on" : ""} onClick={() => setHero(i)} aria-label={`Show photo ${i + 1}`}><img src={f.url} alt="" /></button>)}
                  </div>
                )}
              </div>
              <div style={{ padding: "16px 20px" }}>
                <div className="row-flex" style={{ alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.01em" }}>{price ? money0(price) : "Price not set"}</div>
                    {pay && <div className="small muted">Est. {money0(pay.total)}/mo · 20% down, {(pay.rate * 100).toFixed(2)}% 30-yr fixed</div>}
                  </div>
                  {STATUS[String(p.property_status)] && <Pill s={STATUS[String(p.property_status)].label}>{STATUS[String(p.property_status)].label}</Pill>}
                </div>
                <div className="pd-facts">
                  <div><b>{String(p.beds ?? "—")}</b><span>Beds</span></div>
                  <div><b>{String(p.baths ?? "—")}</b><span>Baths</span></div>
                  <div><b>{p.sqft ? Number(p.sqft).toLocaleString() : "—"}</b><span>Sq ft</span></div>
                  <div><b>{p.lot_sqft ? `${(Number(p.lot_sqft) / 43560).toFixed(2)}` : "—"}</b><span>Acres</span></div>
                  <div><b>{String(p.year_built ?? "—")}</b><span>Built</span></div>
                </div>

                <div className="pd-actions">
                  {!p.mine && !!p.listed_at && p.property_status !== "under_contract" && <button className="btn primary" onClick={() => setOffer(true)}><HandCoins size={16} /> Make an offer</button>}
                  {p.mine && <Link className="btn primary" href={`/app/sell?p=${enc(p.name)}`}><Tag size={16} /> {p.listed_at ? "Manage listing" : "Sell this property"}</Link>}
                  <Link className="btn" href={`/app/apply-loan?${new URLSearchParams({ ...(p.mine ? { property: p.name } : {}), loan_amount: String(pay ? Math.round(pay.loan / 100) : "") })}`}><Landmark size={16} /> Apply for a loan</Link>
                  <Link className="btn" href={`/app/calculators?tab=flip&price=${price / 100}`}><Calculator size={16} /> Run the numbers</Link>
                  {onShowOnMap && <button className="btn" onClick={onShowOnMap}><MapPin size={16} /> Show on map</button>}
                  {p.mine && <Link className="btn ghost" href={`/app/item/${enc(p.name)}`}><ExternalLink size={15} /> Open record</Link>}
                </div>

                {d.data!.offers.length > 0 && (
                  <section className="pd-sec">
                    <h3>{p.mine ? "Offers on this property" : "Your offers"}</h3>
                    {d.data!.offers.map((o) => (
                      <Link key={o.id} href={p.mine ? `/app/sell/offers?o=${o.id}` : `/app/buy/offers?o=${o.id}`} className="row-flex pd-offer">
                        <span style={{ flex: 1 }}><b>{money0(o.amount_cents)}</b>{o.counter_cents ? <span className="small muted"> · countered {money0(o.counter_cents)}</span> : null}</span>
                        <Pill s={o.status}>{o.status}</Pill>
                        <span className="small muted">{ago(o.created_at)}</span>
                      </Link>
                    ))}
                  </section>
                )}

                {p.listing_note ? <section className="pd-sec"><h3>About this home</h3><p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{String(p.listing_note)}</p></section> : null}

                {pay && (
                  <section className="pd-sec">
                    <h3>Monthly payment estimate</h3>
                    <dl className="pd-dl">
                      <dt>Principal & interest</dt><dd>{money0(pay.pi)}</dd>
                      <dt>Property tax (est. 1.2%)</dt><dd>{money0(pay.tax)}</dd>
                      <dt>Homeowners insurance (est.)</dt><dd>{money0(pay.ins)}</dd>
                      <dt style={{ fontWeight: 700 }}>Total</dt><dd style={{ fontWeight: 700 }}>{money0(pay.total)}</dd>
                    </dl>
                    <Link className="link-btn small" href="/app/apply-loan">Compare loan rates</Link>
                  </section>
                )}

                <section className="pd-sec">
                  <h3>Facts</h3>
                  <dl className="pd-dl">
                    <dt>Property type</dt><dd>{pretty(p.property_type) || "—"}</dd>
                    <dt>County</dt><dd>{String(p.county ?? "—")}</dd>
                    {p.parcel_apn ? <><dt>Parcel (APN)</dt><dd>{String(p.parcel_apn)}</dd></> : null}
                    {p.last_sale_date ? <><dt>Last sold</dt><dd>{fmtDate(p.last_sale_date)}{p.last_sale_price_cents ? ` for ${money0(p.last_sale_price_cents)}` : ""}</dd></> : null}
                    {p.estimated_value_cents ? <><dt>Estimated value</dt><dd>{money0(p.estimated_value_cents)}</dd></> : null}
                    {p.mine && p.mortgage_balance_cents ? <><dt>Mortgage balance</dt><dd>{money0(p.mortgage_balance_cents)}</dd></> : null}
                    {p.listed_at ? <><dt>Listed</dt><dd>{fmtDate(p.listed_at)}</dd></> : null}
                  </dl>
                </section>
                {videos.length > 0 && (
                  <section className="pd-sec">
                    <h3>Video</h3>
                    {videos.map((v) => <video key={v.id} src={v.url} controls style={{ width: "100%", borderRadius: 8 }} />)}
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
      {offer && p && <OfferModal p={p} onClose={() => setOffer(false)} onDone={() => { setOffer(false); d.reload(); }} />}
    </>
  );
}

const CONTINGENCIES: [string, string][] = [
  ["inspection", "Inspection"], ["financing", "Financing"], ["appraisal", "Appraisal"], ["sale_of_home", "Sale of my current home"], ["title", "Clear title"], ["hoa_review", "HOA review"], ["insurance", "Insurability"],
];

export function OfferModal({ p, onClose, onDone }: { p: PropRow & { listing_tenant: string }; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const price = priceOf(p);
  const [f, setF] = useState<Record<string, unknown>>({ amount_cents: price || null, earnest_cents: price ? Math.round(price * 0.01) : null, financing: "conventional", inspection_days: 10, contingencies: ["inspection", "financing", "appraisal"], close_date: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const cont = f.contingencies as string[];
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/offers", { method: "POST", json: { ...f, listing_tenant: p.listing_tenant, item: p.name } });
      toast("Offer sent to the seller");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Offer on ${addressOf(p)}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={submit}><FileSignature size={15} /> Send offer</button></>}>
      <ErrorBox error={err} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div className="field"><label htmlFor="of-amt">Offer price<span className="req">*</span></label><CurrencyInput id="of-amt" value={f.amount_cents} onChange={(v) => set("amount_cents", v)} />{price ? <span className="desc">Asking {money0(price)}</span> : null}</div>
        <div className="field"><label htmlFor="of-em">Earnest money</label><CurrencyInput id="of-em" value={f.earnest_cents} onChange={(v) => set("earnest_cents", v)} /></div>
        <div className="field"><label htmlFor="of-fin">Financing</label>
          <select id="of-fin" className="input" value={String(f.financing)} onChange={(e) => set("financing", e.target.value)}>
            {[["cash", "Cash"], ["conventional", "Conventional loan"], ["fha", "FHA loan"], ["va", "VA loan"], ["hard_money", "Hard money / bridge"], ["seller_financing", "Seller financing"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="of-close"><CalendarDays size={13} /> Target closing date</label><input id="of-close" type="date" className="input" value={String(f.close_date)} onChange={(e) => set("close_date", e.target.value)} /></div>
        <div className="field"><label htmlFor="of-insp">Inspection period (days)</label><input id="of-insp" type="number" min={0} max={60} className="input" value={String(f.inspection_days ?? "")} onChange={(e) => set("inspection_days", e.target.value)} /></div>
      </div>
      <div className="field" style={{ marginTop: 14 }}>
        <span className="field-label">Contingencies</span>
        <div className="row-flex" style={{ flexWrap: "wrap", gap: 6 }}>
          {CONTINGENCIES.map(([k, l]) => <button key={k} type="button" aria-pressed={cont.includes(k)} className={`btn pill sm ${cont.includes(k) ? "primary" : ""}`} onClick={() => set("contingencies", cont.includes(k) ? cont.filter((x) => x !== k) : [...cont, k])}>{l}</button>)}
        </div>
      </div>
      <div className="field" style={{ marginTop: 14 }}><label htmlFor="of-msg">Message to the seller</label><textarea id="of-msg" className="input textarea" rows={3} value={String(f.message ?? "")} onChange={(e) => set("message", e.target.value)} /></div>
      <p className="small muted" style={{ marginBottom: 0 }}>Your offer is valid for 3 days. The seller can accept, counter or decline; you will be notified either way.</p>
    </Modal>
  );
}
