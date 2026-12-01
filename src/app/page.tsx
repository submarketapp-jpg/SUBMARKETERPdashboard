// app/page.tsx — the Investor Dashboard: live aggregates from /api/dashboard
// + the 13 sections. Empty tenant = zeros, honestly (no seeded demo data).
// Components follow Sunny's Submarket_Investor_Portal.html: page head with
// crumbs + sub + actions, the auto-fit KPI grid, cards with a head/body
// split, the portal's data table with status chips, and quick view in the
// portal drawer (scrim + 600px panel) — the same data and links as before,
// presented the way the portal presents them.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye } from "lucide-react";
import Drawer from "@/components/Drawer";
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

type Recent = Dashboard["recent"][number];

// Status → the portal's chip colors: green for active/done, amber for
// pending, red for overdue/cancelled, the institutional tint for open,
// neutral gray for everything else.
function statusChip(status: string): string {
  const s = (status || "").toLowerCase();
  if (!s) return "chip neutral";
  if (/(overdue|cancelled|canceled|failed|rejected|lost)/.test(s)) return "chip overdue";
  if (/(pending|review|queued|processing|warning|hold)/.test(s)) return "chip warn";
  if (/(active|submitted|converted|paid|collected|done|disbursed|closed)/.test(s)) return "chip active";
  if (/(open|new|draft|lead)/.test(s)) return "chip open";
  return "chip neutral";
}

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
  const [quick, setQuick] = useState<Recent | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Dashboard>(`/api/dashboard?days=${days}`)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError("");
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const moduleNav = NAVMAP.find((m) => m.name === moduleName);
  const sectionName = search.get("section") || moduleNav?.name || "Invest";

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Submarket</Link>
            <span className="sep" aria-hidden>/</span>
            <span>{sectionName}</span>
            <span className="sep" aria-hidden>/</span>
            <span className="cur">{moduleNav ? moduleNav.name : "Overview"}</span>
          </div>
          <h1>{moduleNav ? moduleNav.name : "Investor Dashboard"}</h1>
          <div className="sub">Live aggregates across properties, deals, sales and loans — the last {data?.days ?? days} days.</div>
        </div>
        <div className="page-actions">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </select>
          <Link href="/doc/Item" className="btn primary">+ New Property</Link>
        </div>
      </div>
      {error && <div className="alert error">The API is unavailable or returned an invalid response: {error}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <div className="label">Properties</div>
              <div className="value">{num(data.properties.properties)}</div>
              <div className="delta">List value {money(data.properties.list_value_cents)}</div>
            </div>
            <div className="kpi">
              <div className="label">Open deals</div>
              <div className="value">{num(data.deals.open)}</div>
              <div className="delta">Pipeline {money(data.deals.pipeline_cents)} · Offers {money(data.deals.offers_cents)}</div>
            </div>
            <div className="kpi">
              <div className="label">Billed ({data.days}d)</div>
              <div className="value">{money(data.sales.billed_cents)}</div>
              <div className="delta">Collected {money(data.sales.collected_cents)} · Outstanding {money(data.sales.outstanding_cents)}</div>
            </div>
            <div className="kpi">
              <div className="label">Loans</div>
              <div className="value">{num(data.loans.total)}</div>
              <div className="delta">Disbursed {money(data.loans.disbursed_cents)} of {money(data.loans.principal_cents)}</div>
            </div>
          </div>
          <div className="grid cols-2">
            <div className="card card-flush">
              <div className="card-head">
                <h2 className="card-title">Recent activity</h2>
                <span className="small muted">{num(data.recent.length)} records</span>
              </div>
              <div className="card-body">
                {data.recent.length === 0 ? (
                  <p className="muted">No records yet. Create a property, an opportunity, or an invoice to see activity here.</p>
                ) : (
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Name</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th style={{ width: 44 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent.map((r) => (
                        <tr key={`${r.doctype}-${r.name}`}>
                          <td>{r.doctype}</td>
                          <td><Link href={`/doc/${encodeURIComponent(r.doctype)}/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                          <td>{money(r.amount_cents)}</td>
                          <td><span className={statusChip(r.status)}>{r.status || "—"}</span></td>
                          <td>
                            <button
                              type="button"
                              className="btn ghost"
                              onClick={() => setQuick(r)}
                              aria-label={`Quick view ${r.name}`}
                              title="Quick view"
                              style={{ width: 32, height: 28, padding: 0, justifyContent: "center" }}
                            >
                              <Eye size={15} aria-hidden />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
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
          {moduleNav && (
            <div className="card card-flush">
              <div className="card-head">
                <h2 className="card-title">{moduleNav.name}</h2>
                <span className="small muted">{num(moduleNav.entries.length)} entries</span>
              </div>
              <div className="card-body">
                <table>
                  <tbody>
                    {moduleNav.entries.map((e) => (
                      <tr key={e.doctype}>
                        <td><Link href={`/doc/${encodeURIComponent(e.doctype)}`}>{e.label}</Link></td>
                        <td className="muted">{e.doctype}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      <Drawer
        open={!!quick}
        onClose={() => setQuick(null)}
        title={quick ? quick.name : ""}
        sub={quick ? `${quick.doctype} · Quick view` : ""}
        foot={
          <>
            <span className="foot-hint">Read-only quick view — nothing is saved.</span>
            <button type="button" className="btn" onClick={() => setQuick(null)}>Close</button>
            {quick && (
              <Link className="btn primary" href={`/doc/${encodeURIComponent(quick.doctype)}/${encodeURIComponent(quick.name)}`}>
                Open full record
              </Link>
            )}
          </>
        }
      >
        {quick && (
          <div className="card card-flush" style={{ marginBottom: 0 }}>
            <div className="kv-grid">
              <div className="kv">
                <div className="k">Type</div>
                <div className="v">{quick.doctype}</div>
              </div>
              <div className="kv">
                <div className="k">Name</div>
                <div className="v">{quick.name}</div>
              </div>
              <div className="kv">
                <div className="k">Amount</div>
                <div className="v">{money(quick.amount_cents)}</div>
              </div>
              <div className="kv">
                <div className="k">Status</div>
                <div className="v"><span className={statusChip(quick.status)}>{quick.status || "—"}</span></div>
              </div>
              <div className="kv">
                <div className="k">Created</div>
                <div className="v" suppressHydrationWarning>
                  {new Date(quick.creation).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
