"use client";
// Homeowner home (buyer/seller shell) — where onboarding lands. One calm
// screen: your property, what to do next, offers, closing, and homes for sale.
import Link from "next/link";
import { ArrowRight, Home, HandCoins, CalendarDays, Camera, ShieldCheck, Search, Plus, Landmark } from "lucide-react";
import { useApi, money0, Loading, Pill, fmtDate } from "@/components/ui";
import { satUrl, addressOf, pretty } from "@/components/property";
import { MarketWidget, VerifyWidget } from "@/components/widgets";
import { HOMEOWNER_CREATE } from "@/nav";

type Item = Record<string, unknown> & { name: string };
type Offer = { id: string; status: string; amount_cents: number; counter_cents: number | null; buyer_name: string | null; buyer_email: string; item_label: string | null };
type Deal = { name: string; end_date: string | null; status: string; fulfilment_status: string; sale_price_cents: number | null; checklist: { fulfilled: number }[] };
const enc = encodeURIComponent;

export default function HomeownerDashboard() {
  const me = useApi<{ user: { name?: string; email: string }; property: string | null }>("/api/me");
  const items = useApi<{ rows: Item[] }>("/api/doc/Item?item_type=property&sort=modified&dir=desc&limit=5");
  const p = items.data?.rows.find((r) => r.name === me.data?.property) ?? items.data?.rows[0];
  const seller = useApi<{ offers: Offer[] }>(p ? `/api/offers?side=seller&item=${enc(p.name)}` : null);
  const buyer = useApi<{ offers: Offer[] }>("/api/offers?side=buyer");
  const deals = useApi<{ deals: Deal[] }>(p ? `/api/deals?item=${enc(p.name)}` : null);
  const files = useApi<{ files: { content_type: string }[] }>(p ? `/api/files?doctype=Item&docname=${enc(p.name)}` : null);
  const first = (me.data?.user.name || "").split(" ")[0];
  const open = (seller.data?.offers ?? []).filter((o) => ["submitted", "countered"].includes(o.status));
  const best = open.reduce<Offer | null>((b, o) => (!b || o.amount_cents > b.amount_cents ? o : b), null);
  const deal = (deals.data?.deals ?? []).find((d) => d.status !== "Cancelled" && d.fulfilment_status !== "Fulfilled");
  const photos = (files.data?.files ?? []).filter((f) => f.content_type.startsWith("image/")).length;
  const docs = (files.data?.files ?? []).length - photos;
  const buyerOpen = (buyer.data?.offers ?? []).filter((o) => ["submitted", "countered"].includes(o.status));
  const chips = HOMEOWNER_CREATE.flatMap((g) => g.items).slice(0, 6);
  const q = p ? `?p=${enc(p.name)}` : "";

  return (
    <div style={{ minHeight: "100%", background: "var(--canvas)" }}>
      <div style={{ background: "var(--surface)", borderBottom: "1px solid var(--line)", padding: "18px 28px" }}>
        <h1 className="h-page" style={{ margin: 0 }}>{first ? `Welcome home, ${first}` : "Welcome home"}</h1>
        <div className="create-chips" style={{ marginTop: 10 }}>
          <span className="label">Create actions</span>
          {chips.map((c) => <Link key={c.label} className="btn pill sm" href={c.href}>{c.label}</Link>)}
        </div>
      </div>
      <div className="page wide" style={{ paddingTop: 22 }}>
        {!items.data ? <Loading rows={6} /> : (
          <div className="dash-grid">
            <div style={{ gridColumn: "span 2" }}>
              {p ? (
                <section className="card dash-card ho-prop">
                  <div className="ho-prop-img">{p.latitude != null ? <img src={satUrl(Number(p.latitude), Number(p.longitude), 720, 300, 0.002)} alt={`Aerial view of ${addressOf(p)}`} /> : <Home size={30} />}</div>
                  <div className="ho-prop-body">
                    <div className="small muted">Your home</div>
                    <h2 style={{ margin: "2px 0 6px", fontSize: 20 }}>{addressOf(p)}</h2>
                    <div className="small muted">{[p.beds && `${p.beds} bd`, p.baths && `${p.baths} ba`, p.sqft && `${Number(p.sqft).toLocaleString()} sqft`, pretty(p.property_type)].filter(Boolean).join(" · ")}</div>
                    <div className="row-flex" style={{ gap: 28, marginTop: 14, flexWrap: "wrap" }}>
                      <div><div className="small muted">Estimated value</div><div className="big-num" style={{ fontSize: 24 }}>{p.estimated_value_cents ? money0(p.estimated_value_cents) : "—"}</div></div>
                      <div><div className="small muted">Asking price</div><div className="big-num" style={{ fontSize: 24 }}>{p.list_price_cents ? money0(p.list_price_cents) : "—"}</div></div>
                      {p.mortgage_balance_cents && p.estimated_value_cents ? <div><div className="small muted">Equity</div><div className="big-num" style={{ fontSize: 24, color: "#15803d" }}>{money0(Number(p.estimated_value_cents) - Number(p.mortgage_balance_cents))}</div></div> : null}
                    </div>
                    <div className="row-flex" style={{ marginTop: 16, flexWrap: "wrap" }}>
                      <Pill s={p.property_status === "under_contract" ? "Pending" : p.listed_at ? "Active" : "Draft"}>{p.property_status === "under_contract" ? "Under contract" : p.listed_at ? "Listed for sale" : "Not listed yet"}</Pill>
                      <Link className="btn primary sm" href={`/app/sell${q}`}>{p.listed_at ? "Manage my sale" : "Get ready to sell"} <ArrowRight size={14} /></Link>
                      <Link className="btn sm" href={`/app/sell/valuation${q}`}>See net proceeds</Link>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="card card-pad dash-card" style={{ justifyContent: "center" }}>
                  <h2 className="h-card"><Home size={18} /> Add your home</h2>
                  <p className="muted">Selling? Add your property to get a valuation, prepare your listing and receive offers. Buying? Start with the map.</p>
                  <div className="row-flex"><Link className="btn primary" href="/app/sell?add=1"><Plus size={15} /> Add my property</Link><Link className="btn" href="/app/map?listed=1"><Search size={15} /> Search homes</Link></div>
                </section>
              )}
            </div>
            <div><VerifyWidget /></div>

            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Offers on your home</h3><Link className="small" href={`/app/sell/offers${q}`}>View all</Link></div>
                <div className="row-flex" style={{ gap: 10 }}><HandCoins size={18} color="var(--muted)" /><span className="small muted">{open.length} open · {(seller.data?.offers ?? []).length} total</span></div>
                <div className="big-num" style={{ marginTop: 6 }}>{best ? money0(best.amount_cents) : "—"}</div>
                <div className="small muted">{best ? `Highest open offer, from ${best.buyer_name || best.buyer_email}` : p?.listed_at ? "No offers yet" : "List your home to receive offers"}</div>
                {open.some((o) => o.status === "submitted") && <div style={{ marginTop: 12 }}><Link className="btn sm primary" href={`/app/sell/offers${q}`}>Review offers</Link></div>}
              </section>
            </div>
            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Closing</h3><Link className="small" href={`/app/sell/closing${q}`}>Details</Link></div>
                <div className="row-flex" style={{ gap: 10 }}><CalendarDays size={18} color="var(--muted)" /><span className="small muted">{deal ? `Contract ${deal.name}` : "Nothing scheduled"}</span></div>
                <div className="big-num" style={{ marginTop: 6 }}>{deal?.end_date ? fmtDate(deal.end_date) : "—"}</div>
                {deal ? (
                  <>
                    <div className="small muted">{deal.checklist.filter((c) => c.fulfilled).length} of {deal.checklist.length} steps complete · {money0(deal.sale_price_cents)}</div>
                    <div className="hs-progress"><i style={{ width: `${deal.checklist.length ? (deal.checklist.filter((c) => c.fulfilled).length / deal.checklist.length) * 100 : 0}%` }} /></div>
                    <Link className="btn sm" href={`/app/sell/deals${q}`}>Open checklist</Link>
                  </>
                ) : <div className="small muted">Accepting an offer schedules your closing.</div>}
              </section>
            </div>
            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Photos & documents</h3><Link className="small" href={`/app/sell/photos${q}`}>Manage</Link></div>
                <div className="row-flex" style={{ gap: 28, marginTop: 4 }}>
                  <div><div className="big-num">{photos}</div><div className="small muted">Photos</div></div>
                  <div><div className="big-num">{docs}</div><div className="small muted">Documents</div></div>
                </div>
                <div className="small muted" style={{ marginTop: 10 }}>{photos < 5 ? "Homes with 5+ photos get far more buyer views." : "Looking good."}</div>
                <div className="row-flex" style={{ marginTop: 12 }}><Link className="btn sm" href={`/app/sell/photos${q}`}><Camera size={14} /> Add photos</Link><Link className="btn sm ghost" href={`/app/sell/condition${q}`}>Condition checklist</Link></div>
              </section>
            </div>

            <div style={{ gridColumn: "1 / -1" }}><MarketWidget title="Homes for sale" limit={3} /></div>

            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Buying</h3><Link className="small" href="/app/buy/offers">My offers</Link></div>
                <div className="big-num">{buyerOpen.length}</div>
                <div className="small muted">Open offers you've made</div>
                <div className="row-flex" style={{ marginTop: 12 }}><Link className="btn sm" href="/app/map?listed=1"><Search size={14} /> Search homes</Link></div>
              </section>
            </div>
            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Financing</h3></div>
                <div className="row-flex" style={{ gap: 10 }}><Landmark size={18} color="var(--muted)" /><span className="small muted">Pre-qualify with Submarket lenders</span></div>
                <p className="small muted">Compare loan rates for your next home or tap your equity — no impact to your credit to see options.</p>
                <Link className="btn sm" href="/app/apply-loan">Compare loan rates</Link>
              </section>
            </div>
            <div>
              <section className="card card-pad dash-card">
                <div className="card-head"><h3 className="card-title">Grow with Submarket</h3></div>
                <div className="row-flex" style={{ gap: 10 }}><ShieldCheck size={18} color="var(--muted)" /><span className="small muted">Own several properties or invest?</span></div>
                <p className="small muted">Switch to the investor workspace for deal analysis, portfolio management, lending and accounting.</p>
                <Link className="btn sm" href="/app/settings/upgrade">See upgrade options</Link>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
