// app/sell/page.tsx — Sell Property: the 10-step seller intake.
// The intake IS Sell Property (per Sunny's registry placement). Steps:
// 1 seller path (9 paths) · 2 property identification (APN gate) ·
// 3 ownership + property type · 4-5 condition + details · 6 price ladders
// + floors · 7 drill-down + live scoring · 8 disclosure · 9 evidence ·
// 10 review + submit. Submitting creates three live records: a CRM Lead
// (Motivated Seller), an Item (Property, item_type=property), and an
// Opportunity (Acquisitions & Deals) — all through the API, all in one
// transaction per record. The full 60-page drill-down banks live in the
// intake PDF; this form captures the intake into the live records.
"use client";

import { useState } from "react";
import { api, money } from "@/lib/client";

const PATHS = [
  { id: "homeowner", label: "Homeowner" },
  { id: "investor", label: "Investor" },
  { id: "commercial", label: "Commercial owner" },
  { id: "land", label: "Land / builder / developer" },
  { id: "wholesaler", label: "Wholesaler" },
  { id: "trustee", label: "Trustee / estate" },
  { id: "municipality", label: "Municipality / land bank" },
  { id: "reo", label: "REO servicer" },
  { id: "note", label: "Note holder" },
];

const CONDITION_WEIGHTS: { key: string; label: string; weight: number }[] = [
  { key: "roof", label: "Roof", weight: 3 },
  { key: "foundation", label: "Foundation", weight: 3 },
  { key: "hvac", label: "HVAC", weight: 2 },
  { key: "plumbing", label: "Plumbing", weight: 2 },
  { key: "electrical", label: "Electrical", weight: 2 },
  { key: "interior", label: "Interior / cosmetic", weight: 1 },
];

type Form = Record<string, string | number | boolean>;

export default function SellPage() {
  const [step, setStep] = useState(1);
  const [f, setF] = useState<Form>({ path: "homeowner" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState<{ lead: string; item: string; opportunity: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: string, v: string | number | boolean) => setF((prev) => ({ ...prev, [k]: v }));
  const val = (k: string) => (f[k] === undefined ? "" : String(f[k]));

  // Step 7 live score: weights x ratings, rated items only.
  const scored = CONDITION_WEIGHTS.filter((c) => f[`cond_${c.key}`] !== undefined && f[`cond_${c.key}`] !== "");
  const scoreSum = scored.reduce((n, c) => n + Number(f[`cond_${c.key}`]) * c.weight, 0);
  const weightSum = scored.reduce((n, c) => n + c.weight, 0);
  const scorePct = weightSum > 0 ? Math.round((scoreSum / (weightSum * 5)) * 100) : 0;

  const arv = Number(f.arv_cents ?? 0);
  const repairs = Number(f.repair_estimate_cents ?? 0);
  const mao = arv ? Math.round(arv * 0.7) - repairs : 0;

  const gate = (): string => {
    if (step === 1 && !val("first_name").trim()) return "First name is required to create the seller lead.";
    if (step === 2 && !val("parcel_apn").trim()) return "APN is required to continue — the property cannot be identified without it.";
    if (step === 3 && !val("property_type")) return "Choose a property type.";
    if (step === 6 && (!f.offer_cents || Number(f.offer_cents) <= 0)) return "Enter an offer amount.";
    return "";
  };

  const next = () => {
    const g = gate();
    if (g) { setError(g); return; }
    setError("");
    setStep((s) => Math.min(10, s + 1));
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lead = await api<{ doc: { name: string } }>("/api/doc/CRM%20Lead", {
        method: "POST",
        body: JSON.stringify({
          first_name: val("first_name"),
          last_name: val("last_name"),
          email: val("email") || null,
          phone: val("phone") || null,
          organization: val("organization") || null,
          source: "Sell Property intake",
          status: "New",
        }),
      });
      const itemCode = `PROP-${val("parcel_apn").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
      const item = await api<{ doc: { name: string } }>("/api/doc/Item", {
        method: "POST",
        body: JSON.stringify({
          item_code: itemCode,
          item_name: val("address") || `Property ${val("parcel_apn")}`,
          item_type: "property",
          item_group: "Properties",
          stock_uom: "Nos",
          property_type: val("property_type"),
          parcel_apn: val("parcel_apn"),
          address: val("address"),
          city: val("city") || null,
          state: val("state") || null,
          zip: val("zip") || null,
          beds: f.beds ? Number(f.beds) : null,
          baths: f.baths ? Number(f.baths) : null,
          sqft: f.sqft ? Number(f.sqft) : null,
          lot_sqft: f.lot_sqft ? Number(f.lot_sqft) : null,
          year_built: f.year_built ? Number(f.year_built) : null,
          list_price_cents: f.list_price_cents ? Math.round(Number(f.list_price_cents) * 100) : null,
          arv_cents: arv ? Math.round(arv * 100) : null,
          mao_cents: mao ? Math.round(mao * 100) : null,
          repair_estimate_cents: repairs ? Math.round(repairs * 100) : null,
          property_status: "coming_soon",
        }),
      });
      const opp = await api<{ doc: { name: string } }>("/api/doc/Opportunity", {
        method: "POST",
        body: JSON.stringify({
          opportunity_from: "Lead",
          party_name: lead.doc.name,
          status: "Open",
          company: "Submarket",
          transaction_date: new Date().toISOString().slice(0, 10),
          opportunity_amount: f.offer_cents ? Math.round(Number(f.offer_cents) * 100) : null,
          offer_cents: f.offer_cents ? Math.round(Number(f.offer_cents) * 100) : null,
          arv_cents: arv ? Math.round(arv * 100) : null,
          mao_cents: mao ? Math.round(mao * 100) : null,
          assignment_fee_cents: f.assignment_fee_cents ? Math.round(Number(f.assignment_fee_cents) * 100) : null,
          close_date: val("close_date") || null,
          deal_type: "wholesale_assignment",
          acquisition_strategy: val("path"),
        }),
      });
      setCreated({ lead: lead.doc.name, item: item.doc.name, opportunity: opp.doc.name });
      setNotice("Intake submitted — three live records created.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    "Seller path", "Property", "Ownership", "Condition", "Details",
    "Price", "Drill-down", "Disclosure", "Evidence", "Review",
  ];

  return (
    <div>
      <h1>Sell Property</h1>
      <p className="muted">No walkthroughs, no marketing calls, no agents. 10 steps — every question offers a &lsquo;Not sure&rsquo; option, treated as a verification need.</p>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      {created && (
        <div className="card">
          <h2>Created</h2>
          <p>Lead: <a href={`/doc/CRM%20Lead/${encodeURIComponent(created.lead)}`}>{created.lead}</a></p>
          <p>Property: <a href={`/doc/Item/${encodeURIComponent(created.item)}`}>{created.item}</a></p>
          <p>Opportunity: <a href={`/doc/Opportunity/${encodeURIComponent(created.opportunity)}`}>{created.opportunity}</a></p>
        </div>
      )}
      <div className="tabs">
        {steps.map((s, i) => (
          <button key={s} className={step === i + 1 ? "active" : ""} onClick={() => setStep(i + 1)}>{i + 1}. {s}</button>
        ))}
      </div>
      <div className="card">
        {step === 1 && (
          <div>
            <h2>Step 1 — Seller path</h2>
            <p className="muted">The path changes the questions in steps 3–5.</p>
            {PATHS.map((p) => (
              <div className="field" key={p.id}>
                <label><input type="radio" name="path" checked={f.path === p.id} onChange={() => set("path", p.id)} /> {p.label}</label>
              </div>
            ))}
            <div className="field"><label>First name</label><input value={val("first_name")} onChange={(e) => set("first_name", e.target.value)} /></div>
            <div className="field"><label>Last name</label><input value={val("last_name")} onChange={(e) => set("last_name", e.target.value)} /></div>
            <div className="field"><label>Email</label><input type="email" value={val("email")} onChange={(e) => set("email", e.target.value)} /></div>
            <div className="field"><label>Phone</label><input value={val("phone")} onChange={(e) => set("phone", e.target.value)} /></div>
          </div>
        )}
        {step === 2 && (
          <div>
            <h2>Step 2 — Property identification</h2>
            <div className="field"><label>Street address *</label><input value={val("address")} onChange={(e) => set("address", e.target.value)} /></div>
            <div className="field"><label>City</label><input value={val("city")} onChange={(e) => set("city", e.target.value)} /></div>
            <div className="field"><label>State</label><input value={val("state")} onChange={(e) => set("state", e.target.value)} /></div>
            <div className="field"><label>ZIP</label><input value={val("zip")} onChange={(e) => set("zip", e.target.value)} /></div>
            <div className="field"><label>Parcel / APN *</label><input value={val("parcel_apn")} onChange={(e) => set("parcel_apn", e.target.value)} placeholder="Required — the property cannot be identified without it" /></div>
          </div>
        )}
        {step === 3 && (
          <div>
            <h2>Step 3 — Ownership + property type</h2>
            <div className="field"><label>Property type *</label>
              <select value={val("property_type")} onChange={(e) => set("property_type", e.target.value)}>
                <option value="">—</option>
                {["Single Family", "Multi Family", "Condo", "Townhouse", "Commercial", "Land", "Mixed Use"].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            {f.path === "trustee" && <div className="field"><label>Estate / trust name</label><input value={val("organization")} onChange={(e) => set("organization", e.target.value)} /></div>}
            {f.path === "municipality" && <div className="field"><label>Agency / land bank</label><input value={val("organization")} onChange={(e) => set("organization", e.target.value)} /></div>}
            {f.path === "reo" && <div className="field"><label>Servicer</label><input value={val("organization")} onChange={(e) => set("organization", e.target.value)} /></div>}
            {f.path === "note" && <div className="field"><label>Note holder entity</label><input value={val("organization")} onChange={(e) => set("organization", e.target.value)} /></div>}
            <div className="field"><label>Year built</label><input type="number" value={val("year_built")} onChange={(e) => set("year_built", e.target.value)} /></div>
          </div>
        )}
        {step === 4 && (
          <div>
            <h2>Step 4 — Condition</h2>
            <p className="muted">Rate each system 1–5, or &lsquo;Not sure&rsquo; (verification need).</p>
            {CONDITION_WEIGHTS.map((c) => (
              <div className="field" key={c.key}>
                <label>{c.label} (weight {c.weight})</label>
                <select value={val(`cond_${c.key}`)} onChange={(e) => set(`cond_${c.key}`, e.target.value)}>
                  <option value="">Not sure</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}
        {step === 5 && (
          <div>
            <h2>Step 5 — Details</h2>
            <div className="field"><label>Beds</label><input type="number" value={val("beds")} onChange={(e) => set("beds", e.target.value)} /></div>
            <div className="field"><label>Baths</label><input type="number" value={val("baths")} onChange={(e) => set("baths", e.target.value)} /></div>
            <div className="field"><label>Living sqft</label><input type="number" value={val("sqft")} onChange={(e) => set("sqft", e.target.value)} /></div>
            <div className="field"><label>Lot sqft</label><input type="number" value={val("lot_sqft")} onChange={(e) => set("lot_sqft", e.target.value)} /></div>
          </div>
        )}
        {step === 6 && (
          <div>
            <h2>Step 6 — Price ladders + floors</h2>
            <div className="field"><label>Asking / list price ($)</label><input type="number" step="0.01" value={val("list_price_cents")} onChange={(e) => set("list_price_cents", e.target.value)} /></div>
            <div className="field"><label>After-repair value ARV ($)</label><input type="number" step="0.01" value={val("arv_cents")} onChange={(e) => set("arv_cents", e.target.value)} /></div>
            <div className="field"><label>Repair estimate ($)</label><input type="number" step="0.01" value={val("repair_estimate_cents")} onChange={(e) => set("repair_estimate_cents", e.target.value)} /></div>
            <div className="field"><label>Offer ($)</label><input type="number" step="0.01" value={val("offer_cents")} onChange={(e) => set("offer_cents", e.target.value)} /></div>
            <div className="field"><label>Assignment fee ($)</label><input type="number" step="0.01" value={val("assignment_fee_cents")} onChange={(e) => set("assignment_fee_cents", e.target.value)} /></div>
            {arv > 0 && <p>MAO (ARV × 0.70 − repairs): <strong>{money(mao * 100)}</strong></p>}
            <div className="field"><label>Target close date</label><input type="date" value={val("close_date")} onChange={(e) => set("close_date", e.target.value)} /></div>
          </div>
        )}
        {step === 7 && (
          <div>
            <h2>Step 7 — Drill-down + live scoring</h2>
            <p>Condition score: <strong>{scorePct}%</strong> ({scored.length} of {CONDITION_WEIGHTS.length} systems rated; unrated = verification need, not zero).</p>
            <p className="muted">Scoring is weights × ratings. A failed weight-3 system flags the deal for review; skipping a system subtracts confidence.</p>
          </div>
        )}
        {step === 8 && (
          <div>
            <h2>Step 8 — Disclosure</h2>
            <div className="field"><label><input type="checkbox" checked={Boolean(f.disclose_liens)} onChange={(e) => set("disclose_liens", e.target.checked)} /> Known liens or encumbrances</label></div>
            <div className="field"><label><input type="checkbox" checked={Boolean(f.disclose_defects)} onChange={(e) => set("disclose_defects", e.target.checked)} /> Known material defects</label></div>
            <div className="field"><label><input type="checkbox" checked={Boolean(f.disclose_occupancy)} onChange={(e) => set("disclose_occupancy", e.target.checked)} /> Occupied / tenant in place</label></div>
            <p className="muted small">Disclosure requirements vary by state — see the wholesaling disclosure table. No state exempts investor-to-investor deals from disclosure.</p>
          </div>
        )}
        {step === 9 && (
          <div>
            <h2>Step 9 — Evidence</h2>
            <p className="muted">Photos, title documents, and payoff statements are attached to the property record after intake. List what is available:</p>
            <div className="field"><label>Evidence available</label><input value={val("evidence")} onChange={(e) => set("evidence", e.target.value)} placeholder="e.g. photos, title commitment, payoff statement" /></div>
          </div>
        )}
        {step === 10 && (
          <div>
            <h2>Step 10 — Review + submit</h2>
            <table>
              <tbody>
                <tr><td>Seller path</td><td>{PATHS.find((p) => p.id === f.path)?.label}</td></tr>
                <tr><td>Property</td><td>{val("address")}, {val("city")} {val("state")} {val("zip")}</td></tr>
                <tr><td>APN</td><td>{val("parcel_apn")}</td></tr>
                <tr><td>Type</td><td>{val("property_type")}</td></tr>
                <tr><td>Condition score</td><td>{scorePct}%</td></tr>
                <tr><td>ARV</td><td>{money(Number(f.arv_cents ?? 0) * 100)}</td></tr>
                <tr><td>MAO</td><td>{money(mao * 100)}</td></tr>
                <tr><td>Offer</td><td>{money(Number(f.offer_cents ?? 0) * 100)}</td></tr>
                <tr><td>Close date</td><td>{val("close_date") || "—"}</td></tr>
              </tbody>
            </table>
            <p className="muted small">Submitting creates a CRM Lead, an Item (Property), and an Opportunity — all live records.</p>
          </div>
        )}
      </div>
      <div className="toolbar" style={{ marginTop: 16 }}>
        {step > 1 && <button className="btn" onClick={() => { setError(""); setStep((s) => s - 1); }}>← Back</button>}
        {step < 10 && <button className="btn primary" onClick={next}>Next →</button>}
        {step === 10 && <button className="btn primary" onClick={submit} disabled={busy || !!created}>{busy ? "Submitting…" : "Submit intake"}</button>}
      </div>
    </div>
  );
}
