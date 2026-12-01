// app/invest/page.tsx — Map Dashboard / Property Details / Matched Properties.
// Property cards built from live Item rows (the properties in this tenant),
// with the facet filters from the top bar. No blank slate, no "API required":
// if the tenant has no properties yet, the page says so and offers New Property.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, money, num } from "@/lib/client";

type FacetValue = { value: string; count: number };
type Row = {
  name: string; item_name: string; item_code: string; item_group: string;
  property_type: string | null; property_status: string | null;
  parcel_apn: string | null; mls_number: string | null;
  beds: number | null; baths: number | null; sqft: number | null;
  lot_sqft: number | null; year_built: number | null;
  address: string | null; city: string | null; state: string | null;
  zip: string | null; county: string | null;
  list_price_cents: string | null; arv_cents: string | null;
  mao_cents: string | null; repair_estimate_cents: string | null;
  standard_rate: string | null; modified: string;
};
type Resp = {
  total: number; limit: number; offset: number; rows: Row[];
  facets: Record<string, FacetValue[]>;
};

const FACET_DEFS: { param: string; label: string }[] = [
  { param: "property_type", label: "Property type" },
  { param: "property_status", label: "Status" },
  { param: "city", label: "City" },
  { param: "state", label: "State" },
  { param: "beds", label: "Beds" },
  { param: "item_group", label: "Group" },
];

export default function InvestPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <InvestInner />
    </Suspense>
  );
}

function InvestInner() {
  const router = useRouter();
  const search = useSearchParams();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState(search.get("q") ?? "");
  const [minPrice, setMinPrice] = useState(search.get("min_price") ?? "");
  const [maxPrice, setMaxPrice] = useState(search.get("max_price") ?? "");

  const params = search.toString();
  useEffect(() => {
    setError("");
    api<Resp>(`/api/invest/properties?${params}`)
      .then(setData)
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function go(next: URLSearchParams) {
    router.push(`/invest${next.toString() ? `?${next}` : ""}`);
  }
  function toggleFacet(param: string, value: string) {
    const next = new URLSearchParams(search.toString());
    if (next.get(param) === value) next.delete(param);
    else next.set(param, value);
    next.delete("offset");
    go(next);
  }
  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(search.toString());
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    next.delete("offset");
    go(next);
  }
  function applyPrice() {
    const next = new URLSearchParams(search.toString());
    if (minPrice.trim()) next.set("min_price", minPrice.trim());
    else next.delete("min_price");
    if (maxPrice.trim()) next.set("max_price", maxPrice.trim());
    else next.delete("max_price");
    next.delete("offset");
    go(next);
  }
  const activeFacets = FACET_DEFS.filter((f) => search.get(f.param)).length
    + (search.get("min_price") || search.get("max_price") ? 1 : 0);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1>Properties</h1>
        <Link href="/doc/Item" className="btn primary">+ New Property</Link>
      </div>
      <p className="muted">
        {data ? `${num(data.total)} ${data.total === 1 ? "property" : "properties"} in this tenant` : "Loading…"}
        {activeFacets > 0 && (
          <> · <Link href="/invest">Clear all filters</Link></>
        )}
      </p>
      {error && <div className="alert error">{error}</div>}
      <form onSubmit={applySearch} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search address, city, parcel APN, MLS #…" aria-label="Search properties"
          style={{ flex: 1 }}
        />
        <button className="btn primary" type="submit">Search</button>
      </form>
      <div className="invest-layout">
        <aside className="facet-rail" aria-label="Facets">
          <h3>Facets</h3>
          {FACET_DEFS.map((f) => {
            const values = data?.facets[f.param] ?? [];
            if (values.length === 0) return null;
            return (
              <div key={f.param} className="facet-group">
                <h4>{f.label}</h4>
                {values.map((v) => {
                  const active = search.get(f.param) === v.value;
                  return (
                    <button
                      key={v.value}
                      className={`facet${active ? " active" : ""}`}
                      onClick={() => toggleFacet(f.param, v.value)}
                      aria-pressed={active}
                    >
                      <span>{v.value}</span>
                      <span className="count">{num(v.count)}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
          <div className="facet-group">
            <h4>Price</h4>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="number" min={0} value={minPrice} onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min $" aria-label="Minimum price" style={{ width: "100%" }}
              />
              <span>–</span>
              <input
                type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max $" aria-label="Maximum price" style={{ width: "100%" }}
              />
            </div>
            <button className="btn" onClick={applyPrice} style={{ marginTop: 8 }}>Apply price</button>
          </div>
        </aside>
        <div className="prop-cards">
          {data && data.rows.length === 0 && data.total === 0 && !search.get("q") && activeFacets === 0 && (
            <div className="card">
              <h2>No properties yet</h2>
              <p className="muted">This tenant has no properties. Create one — it shows up here as a card.</p>
              <p><Link href="/doc/Item" className="btn primary">+ New Property</Link></p>
            </div>
          )}
          {data && data.rows.length === 0 && (search.get("q") || activeFacets > 0) && (
            <div className="card">
              <h2>No properties match these filters</h2>
              <p className="muted">Try a different search or clear the facets.</p>
              <p><Link href="/invest" className="btn">Clear all filters</Link></p>
            </div>
          )}
          {data?.rows.map((r) => (
            <article key={r.name} className="card prop-card">
              <div className="prop-price">
                {r.list_price_cents ? money(r.list_price_cents) : r.standard_rate ? money(r.standard_rate) : "Price not set"}
              </div>
              <h2>
                <Link href={`/doc/${encodeURIComponent("Item")}/${encodeURIComponent(r.name)}`}>
                  {r.item_name || r.name}
                </Link>
              </h2>
              <p className="muted small">
                {[r.address, r.city, r.state, r.zip].filter(Boolean).join(", ") || "No address on file"}
              </p>
              <p className="small">
                {[r.property_type, r.property_status].filter(Boolean).join(" · ") || "Property"}
              </p>
              <div className="prop-facts">
                <span>{r.beds != null ? `${num(r.beds)} bd` : "— bd"}</span>
                <span>{r.baths != null ? `${num(r.baths)} ba` : "— ba"}</span>
                <span>{r.sqft != null ? `${num(r.sqft)} sqft` : "— sqft"}</span>
                <span>{r.year_built ? `Built ${r.year_built}` : "Year n/a"}</span>
              </div>
              <div className="prop-meta small muted">
                {r.parcel_apn && <span>APN {r.parcel_apn}</span>}
                {r.mls_number && <span>MLS {r.mls_number}</span>}
                {r.arv_cents && <span>ARV {money(r.arv_cents)}</span>}
                {r.mao_cents && <span>MAO {money(r.mao_cents)}</span>}
                {r.repair_estimate_cents && <span>Repairs {money(r.repair_estimate_cents)}</span>}
              </div>
              <p>
                <Link href={`/doc/${encodeURIComponent("Item")}/${encodeURIComponent(r.name)}`}>Open property →</Link>
                {" · "}
                <Link href="/underwriting">Underwrite →</Link>
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
