// app/page.tsx — the Investor Dashboard: live aggregates from /api/dashboard
// + the 13 sections. Empty tenant = zeros, honestly (no seeded demo data).
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, money, num } from "@/lib/client";
import { NAVMAP } from "@/lib/nav";

type Dashboard = {
  days: number;
  properties: { total: number; properties: number; list_value_cents: string };
  deals: { total: number; open: number; pipeline_cents: string; offers_cents: string };
  sales: { invoices: number; billed_cents: string; collected_cents: string; outstanding_cents: string };
  loans: { total: number; principal_cents: string; disbursed_cents: string; repaid_cents: string };
  leads: { total: number; converted: number };
  recent: { doctype: string; name: string; amount_cents: string; status: string; creation: string }[];
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <DashboardInner />
    </Suspense>
  );
}

function DashboardInner() {
  const search = useSearchParams();
  const moduleName = search.get("module");
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [days, setDays] = useState(30);

  useEffect(() => {
    setError("");
    api<Dashboard>(`/api/dashboard?days=${days}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [days]);

  const module = NAVMAP.find((m) => m.name === moduleName);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>{module ? module.name : "Investor Dashboard"}</h1>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last 12 months</option>
        </select>
      </div>
      {error && <div className="alert error">The API is unavailable or returned an invalid response: {error}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          <div className="grid cols-4">
            <div className="card stat">
              <div className="label">Properties</div>
              <div className="value">{num(data.properties.properties)}</div>
              <div className="sub">List value {money(data.properties.list_value_cents)}</div>
            </div>
            <div className="card stat">
              <div className="label">Open deals</div>
              <div className="value">{num(data.deals.open)}</div>
              <div className="sub">Pipeline {money(data.deals.pipeline_cents)}</div>
            </div>
            <div className="card stat">
              <div className="label">Billed ({data.days}d)</div>
              <div className="value">{money(data.sales.billed_cents)}</div>
              <div className="sub">Collected {money(data.sales.collected_cents)} · Outstanding {money(data.sales.outstanding_cents)}</div>
            </div>
            <div className="card stat">
              <div className="label">Loans</div>
              <div className="value">{num(data.loans.total)}</div>
              <div className="sub">Disbursed {money(data.loans.disbursed_cents)} of {money(data.loans.principal_cents)}</div>
            </div>
          </div>
          <div className="grid cols-2">
            <div className="card">
              <h2>Recent activity</h2>
              {data.recent.length === 0 ? (
                <p className="muted">No records yet. Create a property, an opportunity, or an invoice to see activity here.</p>
              ) : (
                <table>
                  <thead><tr><th>Type</th><th>Name</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.recent.map((r) => (
                      <tr key={`${r.doctype}-${r.name}`}>
                        <td>{r.doctype}</td>
                        <td><Link href={`/doc/${encodeURIComponent(r.doctype)}/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                        <td>{money(r.amount_cents)}</td>
                        <td>{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="card">
              <h2>Leads</h2>
              <p>{num(data.leads.total)} leads in the last {data.days} days · {num(data.leads.converted)} converted to deals.</p>
              <p><Link href="/doc/CRM%20Lead">Open leads →</Link></p>
              <h2>Modules</h2>
              <p className="muted small">13 sections · 1,322 DocTypes · every DocType reachable from the side rail.</p>
              <p>
                <Link href="/frappe" className="btn">Browse the source catalog</Link>{" "}
                <Link href="/sell" className="btn primary">Sell Property</Link>
              </p>
            </div>
          </div>
          {module && (
            <div className="card">
              <h2>{module.name}</h2>
              <table>
                <tbody>
                  {module.entries.map((e) => (
                    <tr key={e.doctype}>
                      <td><Link href={`/doc/${encodeURIComponent(e.doctype)}`}>{e.label}</Link></td>
                      <td className="muted">{e.doctype}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
