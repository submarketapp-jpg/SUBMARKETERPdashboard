"use client";
// Loan dashboard — Lending home: portfolio KPIs, delinquency aging,
// application pipeline with underwriting decisions, upcoming maturities and
// monthly collections. Backed by /api/lending/overview.
import Link from "next/link";
import { useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell } from "recharts";
import { Plus, Calculator, FileText, Landmark, Check, X } from "lucide-react";
import { api, useApi, money0, fmtDate, Loading, ErrorBox, Empty, Pill, useToast, invalidate, Menu } from "@/components/ui";

type Row = Record<string, unknown>;
type Overview = {
  portfolio: { loans: number; outstanding: number; committed: number; wavg_rate: number; delinquent: number; delinquent_amt: number };
  buckets: { b: string; n: number; amt: number }[];
  pipeline: { s: string; n: number; amt: number }[];
  byProduct: { product: string; n: number; amt: number }[];
  maturities: Row[];
  apps: Row[];
  collections: { m: string; amt: number; principal: number; interest: number }[];
};
const BUCKETS = ["Current", "1–30", "31–60", "61–90", "90+"];
const BUCKET_COLORS = ["#2ca01c", "#e8a317", "#d4731a", "#d52b1e", "#8b0000"];
const PIPE = ["Draft", "Open", "Approved", "Rejected"];
const PIE = ["#0077c5", "#2ca01c", "#e8a317", "#716d67", "#8e44ad", "#d52b1e", "#16a085"];
const enc = encodeURIComponent;

export default function LoanDashboard() {
  const { data, error, loading, reload } = useApi<Overview>("/api/lending/overview");
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (name: string, decision: "Approved" | "Rejected") => {
    setBusy(name);
    try {
      await api("/api/lending/decide", { method: "POST", json: { name, decision } });
      toast(`${name} ${decision.toLowerCase()}`);
      invalidate("/api/doc/Loan%20Application");
      reload();
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(null); }
  };
  const months = (() => {
    const out: { m: string; label: string; principal: number; interest: number }[] = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const r = data?.collections.find((x) => x.m === m);
      out.push({ m, label: d.toLocaleString("en-US", { month: "short" }), principal: Number(r?.principal ?? 0) / 100, interest: Number(r?.interest ?? 0) / 100 });
    }
    return out;
  })();
  const p = data?.portfolio;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Loan dashboard</h1>
          <div className="sub">Your lending portfolio, pipeline and collections.</div>
        </div>
        <div className="row-flex">
          <Link className="btn" href="/app/calculators?tab=amortization"><Calculator size={15} /> Calculators</Link>
          <Menu label={<><Plus size={15} /> New</>} className="btn primary" align="right">
            {(close) => <>
              <Link className="menu-item" href="/app/apply-loan" onClick={close}>Loan application</Link>
              <Link className="menu-item" href="/app/loan/new" onClick={close}>Loan</Link>
              <Link className="menu-item" href="/app/loan-disbursement/new" onClick={close}>Disbursement</Link>
              <Link className="menu-item" href="/app/loan-repayment/new" onClick={close}>Repayment</Link>
              <Link className="menu-item" href="/app/loan-product/new" onClick={close}>Loan program</Link>
            </>}
          </Menu>
        </div>
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading rows={6} />}
      {data && p && (
        <>
          <div className="kpi-row">
            <Kpi label="Outstanding principal" value={money0(p.outstanding)} sub={`${p.loans} active loan${p.loans === 1 ? "" : "s"}`} href="/app/loan" />
            <Kpi label="Committed" value={money0(p.committed)} sub="Total loan amounts" href="/app/loan" />
            <Kpi label="Weighted avg. rate" value={p.wavg_rate ? `${Number(p.wavg_rate).toFixed(2)}%` : "—"} sub="By loan amount" />
            <Kpi label="Delinquent" value={money0(p.delinquent_amt)} sub={`${p.delinquent} loan${p.delinquent === 1 ? "" : "s"} past due`} tone={p.delinquent ? "bad" : undefined} href="/app/loan?days_past_due__gt=0" />
            <Kpi label="In pipeline" value={money0(data.pipeline.filter((x) => x.s === "Open" || x.s === "Draft").reduce((s, x) => s + Number(x.amt), 0))} sub={`${data.pipeline.filter((x) => x.s === "Open" || x.s === "Draft").reduce((s, x) => s + x.n, 0)} applications`} href="/app/loan-application" />
          </div>

          <div className="grid dash" style={{ marginTop: 16 }}>
            <section className="card">
              <div className="card-pad card-head" style={{ marginBottom: 0 }}>
                <h3 className="card-title">Applications</h3>
                <Link className="small" href="/app/loan-application">View all</Link>
              </div>
              <div className="pipe">
                {PIPE.map((s) => {
                  const r = data.pipeline.find((x) => x.s === s);
                  return (
                    <Link key={s} className="pipe-step" href={`/app/loan-application${s === "Draft" ? "?docstatus=0" : `?status=${s}`}`}>
                      <div className="small muted">{s}</div>
                      <div className="v">{r?.n ?? 0}</div>
                      <div className="small">{money0(r?.amt ?? 0)}</div>
                    </Link>
                  );
                })}
              </div>
              {data.apps.length === 0 ? (
                <Empty icon={<FileText size={26} />} title="No applications yet" text="Borrowers apply through the guided application; you review and approve here." action={<Link className="btn primary" href="/app/apply-loan">Start an application</Link>} />
              ) : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Application</th><th>Borrower</th><th>Property</th><th className="right">Amount</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {data.apps.map((a) => {
                        const st = Number(a.docstatus) === 0 ? "Draft" : Number(a.docstatus) === 2 ? "Cancelled" : String(a.status || "Open");
                        return (
                          <tr key={String(a.name)}>
                            <td><Link href={`/app/loan-application/${enc(String(a.name))}`}>{String(a.name)}</Link><div className="small muted">{String(a.loan_product ?? "")}</div></td>
                            <td>{String(a.applicant_name ?? a.applicant ?? "")}</td>
                            <td className="small">{String(a.collateral_address ?? "")}</td>
                            <td className="right num">{money0(a.loan_amount)}</td>
                            <td><Pill s={st}>{st}</Pill></td>
                            <td className="right" style={{ whiteSpace: "nowrap" }}>
                              {st === "Open" && <>
                                <button className="btn sm" disabled={busy === a.name} onClick={() => decide(String(a.name), "Approved")}><Check size={13} /> Approve</button>{" "}
                                <button className="btn sm" disabled={busy === a.name} onClick={() => decide(String(a.name), "Rejected")} aria-label="Reject"><X size={13} /></button>
                              </>}
                              {st === "Approved" && Boolean(a.loan) && <Link className="btn sm" href={`/app/loan/${enc(String(a.loan))}`}>View loan</Link>}
                              {st === "Approved" && !a.loan && <Link className="btn sm primary" href={`/app/loan/new?from_doctype=Loan%20Application&from_name=${enc(String(a.name))}`}>Create loan</Link>}
                              {st === "Draft" && <Link className="btn sm" href={`/app/loan-application/${enc(String(a.name))}`}>Finish</Link>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card card-pad">
              <div className="card-head"><h3 className="card-title">Delinquency aging</h3></div>
              {p.loans === 0 ? <p className="muted small">Aging appears once loans are booked.</p> : (
                <div className="aging">
                  {BUCKETS.map((b, i) => {
                    const r = data.buckets.find((x) => x.b === b);
                    const tot = data.buckets.reduce((s, x) => s + Number(x.amt), 0) || 1;
                    return (
                      <div key={b} className="aging-row">
                        <span className="small" style={{ width: 64 }}>{b}</span>
                        <div className="aging-bar"><i style={{ width: `${(Number(r?.amt ?? 0) / tot) * 100}%`, background: BUCKET_COLORS[i] }} /></div>
                        <span className="small num right" style={{ width: 110 }}>{money0(r?.amt ?? 0)} <span className="muted">({r?.n ?? 0})</span></span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="card-head" style={{ marginTop: 20 }}><h3 className="card-title">Portfolio by program</h3></div>
              {data.byProduct.length === 0 ? <p className="muted small">No active loans.</p> : (
                <div style={{ height: 180 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={data.byProduct.map((x) => ({ ...x, v: Number(x.amt) / 100 }))} dataKey="v" nameKey="product" innerRadius={45} outerRadius={75} paddingAngle={2}>
                        {data.byProduct.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
                      </Pie>
                      <Tooltip formatter={(n) => money0(Number(n) * 100)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          <div className="grid c2" style={{ marginTop: 16 }}>
            <section className="card card-pad">
              <div className="card-head"><h3 className="card-title">Collections — last 12 months</h3><Link className="small" href="/app/loan-repayment">Repayments</Link></div>
              <div style={{ height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={months}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line-soft)" />
                    <XAxis dataKey="label" fontSize={12} />
                    <YAxis tickFormatter={(n) => `$${n >= 1000 ? Math.round(n / 1000) + "k" : n}`} fontSize={12} width={50} />
                    <Tooltip formatter={(n) => money0(Number(n) * 100)} />
                    <Bar dataKey="principal" name="Principal" stackId="a" fill="#0077c5" />
                    <Bar dataKey="interest" name="Interest" stackId="a" fill="#2ca01c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="card">
              <div className="card-pad card-head" style={{ marginBottom: 0 }}><h3 className="card-title">Upcoming maturities</h3><Link className="small" href="/app/loan">All loans</Link></div>
              {data.maturities.length === 0 ? (
                <Empty icon={<Landmark size={26} />} title="No active loans" text="Approve an application and create its loan, or book an existing loan directly." action={<Link className="btn" href="/app/loan/new">Book a loan</Link>} />
              ) : (
                <table className="tbl">
                  <thead><tr><th>Loan</th><th>Borrower</th><th className="right">Amount</th><th className="right">Rate</th><th>Matures</th></tr></thead>
                  <tbody>
                    {data.maturities.map((l) => (
                      <tr key={String(l.name)}>
                        <td><Link href={`/app/loan/${enc(String(l.name))}`}>{String(l.name)}</Link></td>
                        <td>{String(l.applicant_name ?? l.applicant ?? "")}</td>
                        <td className="right num">{money0(l.loan_amount)}</td>
                        <td className="right num">{Number(l.rate_of_interest ?? 0).toFixed(2)}%</td>
                        <td>{fmtDate(l.maturity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, href, tone }: { label: string; value: string; sub?: string; href?: string; tone?: "bad" }) {
  const body = <><div className="small muted">{label}</div><div className={`kpi-v ${tone ?? ""}`}>{value}</div>{sub && <div className="small muted">{sub}</div>}</>;
  return href ? <Link className="kpi card" href={href}>{body}</Link> : <div className="kpi card">{body}</div>;
}

