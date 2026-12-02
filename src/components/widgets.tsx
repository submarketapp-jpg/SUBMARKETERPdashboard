"use client";
// Dashboard widgets shared by the investor overview and the homeowner home:
// live market property cards (PostGIS) with the smart drawer, and the KYC
// verification status card.
import Link from "next/link";
import { useState } from "react";
import { ShieldCheck, ArrowRight, MapPin } from "lucide-react";
import { useApi, Loading } from "@/components/ui";
import { PropertyCard, PropertyDrawer, type PropRow } from "@/components/property";

type FC = { features: { id: string; geometry: { coordinates: [number, number] }; properties: PropRow }[] };

export function MarketWidget({ title = "Properties for sale", limit = 3 }: { title?: string; limit?: number }) {
  const d = useApi<FC>(`/api/geo/properties?listed=1&scope=market&limit=60`);
  const [open, setOpen] = useState<PropRow | null>(null);
  const rows = (d.data?.features ?? [])
    .map((f) => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }) as PropRow)
    .sort((a, b) => String(b.listed_at ?? "").localeCompare(String(a.listed_at ?? "")))
    .slice(0, limit);
  return (
    <section className="card card-pad dash-card">
      <div className="card-head"><h3 className="card-title">{title}</h3><Link className="small" href="/app/map?listed=1">Open map <ArrowRight size={13} style={{ verticalAlign: -2 }} /></Link></div>
      {!d.data ? <Loading rows={3} /> : rows.length === 0 ? (
        <div className="empty" style={{ padding: 20 }}><MapPin size={22} /><p className="small muted">No listings on Submarket yet. New listings show up here as soon as sellers publish them.</p></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${limit}, minmax(0, 1fr))`, gap: 12 }}>
          {rows.map((p) => <PropertyCard key={`${p.listing_tenant}:${p.name}`} p={p} onOpen={() => setOpen(p)} />)}
        </div>
      )}
      {open && <PropertyDrawer tenant={String(open.listing_tenant ?? "")} item={open.name} onClose={() => setOpen(null)} />}
    </section>
  );
}

const SECTIONS: [string, string][] = [["identity", "Identity"], ["aml", "Background & funds"], ["investor", "Investor status"], ["seller", "Seller authority"], ["entity", "Entity"]];
export function VerifyWidget() {
  const me = useApi<{ kyc: Record<string, string> }>("/api/me");
  const k = me.data?.kyc ?? {};
  const done = SECTIONS.filter(([s]) => k[s] === "submitted" || k[s] === "verified").length;
  return (
    <section className="card card-pad dash-card">
      <div className="card-head"><h3 className="card-title">Verification</h3><span className="small muted">{done} of {SECTIONS.length}</span></div>
      <div className="row-flex" style={{ gap: 10, marginBottom: 10 }}><ShieldCheck size={18} color={done === SECTIONS.length ? "#15803d" : "var(--muted)"} /><span className="small">{done === SECTIONS.length ? "All sections submitted" : "KYC/AML and investor status (Reg D & Reg CF)"}</span></div>
      <div className="hs-progress"><i style={{ width: `${(done / SECTIONS.length) * 100}%` }} /></div>
      <ul className="hs-list" style={{ marginTop: 10 }}>
        {SECTIONS.map(([s, l]) => <li key={s} className="small" style={{ justifyContent: "space-between" }}><span>{l}</span><span className="muted">{(k[s] ?? "not started").replace(/_/g, " ")}</span></li>)}
      </ul>
      <div style={{ marginTop: 12 }}><Link className="btn sm" href="/app/verify">{done ? "Continue verification" : "Start verification"}</Link></div>
    </section>
  );
}
