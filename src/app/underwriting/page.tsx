// app/underwriting/page.tsx — the live underwriting calculator: pick an
// Opportunity, run the math (MAO / NOI / cap / DSCR / cash-on-cash), see
// which values were stored and which were computed.
"use client";

import { useState } from "react";
import { api, money } from "@/lib/client";

type Result = {
  inputs: Record<string, unknown>;
  mao_cents: number;
  mao_source: string;
  noi_cents: number;
  cap_rate_pct: number | null;
  dscr: number | null;
  annual_cash_flow_cents: number;
  cash_on_cash_pct: number | null;
  spread_cents: number;
};

export default function UnderwritingPage() {
  const [name, setName] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setError("");
    try {
      const r = await api<Result>("/api/underwriting", { method: "POST", body: JSON.stringify({ opportunity: name }) });
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <h1>Underwriting</h1>
      <p className="muted">MAO = ARV × 0.70 − repairs when not stored. NOI from gross scheduled rent, vacancy and operating expenses. Computed values persist to the opportunity.</p>
      {error && <div className="alert error">{error}</div>}
      <div className="toolbar">
        <input placeholder="Opportunity name…" value={name} onChange={(e) => setName(e.target.value)} aria-label="Opportunity name" style={{ minWidth: 280 }} />
        <button className="btn primary" onClick={run} disabled={!name.trim() || running}>{running ? "Running…" : "Run underwriting"}</button>
      </div>
      {result && (
        <>
          <div className="grid cols-4">
            <div className="card stat"><div className="label">MAO</div><div className="value">{money(result.mao_cents)}</div><div className="sub">{result.mao_source}</div></div>
            <div className="card stat"><div className="label">NOI</div><div className="value">{money(result.noi_cents)}</div><div className="sub">Annual</div></div>
            <div className="card stat"><div className="label">Cap rate</div><div className="value">{result.cap_rate_pct === null ? "—" : `${result.cap_rate_pct}%`}</div><div className="sub">NOI / price</div></div>
            <div className="card stat"><div className="label">DSCR</div><div className="value">{result.dscr === null ? "—" : result.dscr}</div><div className="sub">NOI / debt service</div></div>
          </div>
          <div className="grid cols-2">
            <div className="card stat"><div className="label">Annual cash flow</div><div className="value">{money(result.annual_cash_flow_cents)}</div></div>
            <div className="card stat"><div className="label">Cash-on-cash</div><div className="value">{result.cash_on_cash_pct === null ? "—" : `${result.cash_on_cash_pct}%`}</div><div className="sub">Spread {money(result.spread_cents)}</div></div>
          </div>
          <div className="card">
            <h2>Inputs</h2>
            <table>
              <tbody>
                {Object.entries(result.inputs).map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td>{k.endsWith("_cents") ? money(v) : String(v)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
