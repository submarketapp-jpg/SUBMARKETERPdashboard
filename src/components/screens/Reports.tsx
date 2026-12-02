"use client";
// Reports center (QuickBooks "Standard reports") and the report viewer:
// date-range presets, report-specific filters, print, CSV export, drill
// down from account / document links. Backed by /api/reports and
// /api/reports/:report (lib/reports.ts over GL Entry and the DocTypes).
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { Search, Star, Printer, Download, ChevronLeft } from "lucide-react";
import { useApi, money, fmtDate, Loading, ErrorBox, Empty, api, today } from "@/components/ui";
import { docHref } from "@/nav";

type Col = { key: string; label: string; type?: string; doctype?: string };
type Rep = { name: string; title: string; columns: Col[]; rows: Record<string, unknown>[]; summary?: { label: string; value: number; type?: string }[]; filters?: string[] };
const enc = encodeURIComponent;

export function ReportsIndex() {
  const { data, error } = useApi<{ reports: { name: string; title: string; group: string; description: string }[] }>("/api/reports");
  const favs = useApi<{ favorites: { href: string; label: string }[] }>("/api/favorites");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"standard" | "favorites">("standard");
  const favSet = new Set((favs.data?.favorites ?? []).map((f) => f.href));
  const list = (data?.reports ?? []).filter((r) => (!q || `${r.title} ${r.description}`.toLowerCase().includes(q.toLowerCase())) && (tab === "standard" || favSet.has(`/app/reports/${r.name}`)));
  const groups = [...new Set(list.map((r) => r.group))];
  const toggleFav = async (name: string, title: string) => {
    const route = `/app/reports/${name}`;
    if (favSet.has(route)) await api(`/api/favorites?href=${enc(route)}`, { method: "DELETE" }).catch(() => {});
    else await api("/api/favorites", { method: "POST", json: { href: route, label: title } }).catch(() => {});
    favs.reload();
  };
  return (
    <div className="page wide">
      <div className="page-head"><h1>Reports</h1></div>
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === "standard"} onClick={() => setTab("standard")}>Standard reports</button>
        <button className="tab" role="tab" aria-selected={tab === "favorites"} onClick={() => setTab("favorites")}>Favorites</button>
      </div>
      <div className="list-toolbar"><div style={{ position: "relative", width: 340 }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Type report name here" aria-label="Find report" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <ErrorBox error={error} />
      {!data ? <Loading rows={8} /> : list.length === 0 ? <Empty title={tab === "favorites" ? "No favorite reports" : "No reports match"} text={tab === "favorites" ? "Star a report to pin it here." : ""} /> : groups.map((g) => (
        <section key={g} className="card" style={{ marginBottom: 16 }}>
          <h3 className="card-title" style={{ padding: "14px 18px", borderBottom: "1px solid var(--line)", margin: 0 }}>{g}</h3>
          <div className="report-grid">
            {list.filter((r) => r.group === g).map((r) => (
              <div key={r.name} className="report-link">
                <Link href={`/app/reports/${r.name}`}><b>{r.title}</b><div className="small muted">{r.description}</div></Link>
                <button className="icon-btn" aria-label={favSet.has(`/app/reports/${r.name}`) ? "Remove from favorites" : "Add to favorites"} aria-pressed={favSet.has(`/app/reports/${r.name}`)} onClick={() => toggleFav(r.name, r.title)}>
                  <Star size={16} fill={favSet.has(`/app/reports/${r.name}`) ? "#f2a900" : "none"} color={favSet.has(`/app/reports/${r.name}`) ? "#f2a900" : "currentColor"} />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const presets = () => {
  const d = new Date(today() + "T00:00:00");
  const y = d.getFullYear(), m = d.getMonth();
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const q0 = Math.floor(m / 3) * 3;
  return {
    "This month": [iso(new Date(Date.UTC(y, m, 1))), today()],
    "Last month": [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 0)))],
    "This quarter": [iso(new Date(Date.UTC(y, q0, 1))), today()],
    "This year to date": [`${y}-01-01`, today()],
    "Last year": [`${y - 1}-01-01`, `${y - 1}-12-31`],
    "Last 12 months": [iso(new Date(Date.UTC(y, m - 11, 1))), today()],
  } as Record<string, [string, string]>;
};

export function ReportView({ report }: { report: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const me = useApi<{ companies: { name: string }[] }>("/api/me");
  const qs = sp.toString();
  const { data, error, loading } = useApi<Rep>(`/api/reports/${report}${qs ? `?${qs}` : ""}`);
  const P = useMemo(presets, []);
  const [from, setFrom] = useState(sp.get("from") ?? `${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(sp.get("to") ?? new Date().toLocaleDateString("en-CA"));
  const [asOf, setAsOf] = useState(sp.get("as_of") ?? new Date().toLocaleDateString("en-CA"));
  const [account, setAccount] = useState(sp.get("account") ?? "");
  const [party, setParty] = useState(sp.get("party") ?? "");
  const run = (over: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    const v = { from, to, as_of: asOf, account, party, ...over };
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x);
    router.replace(`${pathname}?${p}`);
  };
  const f = data?.filters ?? [];
  const cell = (c: Col, r: Record<string, unknown>) => {
    const v = r[c.key];
    if (v === null || v === undefined || v === "") return "";
    if (c.type === "money") return money(v);
    if (c.type === "date") return fmtDate(v);
    if (c.type === "percent") return `${Number(v).toFixed(2)}%`;
    if (c.type === "int") return Number(v).toLocaleString();
    if (c.type === "link") {
      const dt = c.doctype ?? (r.voucher_type as string);
      if (dt === "Account") return <Link href={`/app/chart-of-accounts/register?account=${enc(String(v))}`}>{String(v)}</Link>;
      if (dt === "Customer") return <Link href={`/app/customers/${enc(String(v))}`}>{String(r.party_name ?? v)}</Link>;
      if (dt === "Supplier") return <Link href={`/app/vendors/${enc(String(v))}`}>{String(r.party_name ?? v)}</Link>;
      return dt ? <Link href={docHref(dt, String(v))}>{String(v)}</Link> : String(v);
    }
    if (c.key === "label" && r.account) return <Link href={`/app/chart-of-accounts/register?account=${enc(String(r.account))}`} style={{ color: "inherit" }}>{String(v)}</Link>;
    return String(v);
  };
  const exportCsv = () => {
    if (!data) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [data.columns.map((c) => esc(c.label)).join(","), ...data.rows.map((r) => data.columns.map((c) => esc(c.type === "money" ? (Number(r[c.key] ?? 0) / 100).toFixed(2) : r[c.key])).join(","))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })); a.download = `${data.title}.csv`; a.click();
  };
  const totals = data?.columns.filter((c) => c.type === "money").map((c) => c.key) ?? [];
  const showTotal = data && !data.rows.some((r) => "_indent" in r) && data.rows.length > 1 && totals.length > 0 && !["general-ledger"].includes(report);

  return (
    <div className="page wide report-page">
      <div className="crumbs no-print"><Link href="/app/reports"><ChevronLeft size={13} style={{ verticalAlign: -2 }} /> Back to report list</Link></div>
      <div className="report-filters no-print">
        {(f.includes("from") || f.includes("to")) && <>
          <div><label className="label" htmlFor="rf-period">Report period</label>
            <select id="rf-period" className="select" style={{ width: 180 }} value="" onChange={(e) => { const r = P[e.target.value]; if (r) { setFrom(r[0]); setTo(r[1]); run({ from: r[0], to: r[1] }); } }}>
              <option value="">{sp.get("from") || sp.get("to") ? "Custom" : "This year to date"}</option>{Object.keys(P).map((k) => <option key={k}>{k}</option>)}
            </select></div>
          <div><label className="label" htmlFor="rf-from">From</label><input id="rf-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label" htmlFor="rf-to">To</label><input id="rf-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </>}
        {f.includes("as_of") && <div><label className="label" htmlFor="rf-asof">As of</label><input id="rf-asof" type="date" className="input" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></div>}
        {f.includes("account") && <div><label className="label" htmlFor="rf-acct">Account</label><input id="rf-acct" className="input" style={{ width: 240 }} value={account} onChange={(e) => setAccount(e.target.value)} placeholder="All accounts" /></div>}
        {f.includes("party") && <div><label className="label" htmlFor="rf-party">Name</label><input id="rf-party" className="input" style={{ width: 200 }} value={party} onChange={(e) => setParty(e.target.value)} placeholder="All" /></div>}
        <button className="btn primary" style={{ alignSelf: "flex-end" }} onClick={() => run()}>Run report</button>
        <span className="spacer" />
        <button className="icon-btn" style={{ alignSelf: "flex-end" }} aria-label="Print" onClick={() => window.print()}><Printer size={18} /></button>
        <button className="icon-btn" style={{ alignSelf: "flex-end" }} aria-label="Export to CSV" onClick={exportCsv}><Download size={18} /></button>
      </div>
      <ErrorBox error={error} />
      <div className="report-sheet">
        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{data?.title ?? "Report"}</div>
          <div className="muted">{me.data?.companies?.[0]?.name ?? ""}</div>
          <div className="small muted">{sp.get("as_of") ? `As of ${fmtDate(sp.get("as_of"))}` : sp.get("from") || sp.get("to") ? `${fmtDate(sp.get("from"))} – ${fmtDate(sp.get("to"))}` : data?.columns.find((c) => c.type === "money" && /\d{4}/.test(c.label))?.label ?? ""}</div>
        </div>
        {!data || loading ? <Loading rows={10} /> : data.rows.length === 0 ? <Empty title="No data for this period" text="Try a wider date range." /> : (
          <table className="tbl report-tbl">
            <thead><tr>{data.columns.map((c) => <th key={c.key} className={["money", "int", "percent"].includes(c.type ?? "") ? "r" : ""}>{c.label}</th>)}</tr></thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={i} className={r._bold ? "bold" : ""}>
                  {data.columns.map((c, j) => <td key={c.key} className={["money", "int", "percent"].includes(c.type ?? "") ? "r" : ""} style={j === 0 && r._indent ? { paddingLeft: 14 + Number(r._indent) * 18 } : undefined}>{cell(c, r)}</td>)}
                </tr>
              ))}
            </tbody>
            {showTotal && <tfoot><tr>{data.columns.map((c, j) => <td key={c.key} className={c.type === "money" ? "r" : ""}>{j === 0 ? "TOTAL" : totals.includes(c.key) && !["balance"].includes(c.key) ? money(data.rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0)) : ""}</td>)}</tr></tfoot>}
          </table>
        )}
        {data?.summary?.length ? <div className="totals" style={{ maxWidth: 360, marginLeft: "auto", marginTop: 14 }}>{data.summary.map((s) => <div key={s.label} className="row grand"><span>{s.label}</span><span>{money(s.value)}</span></div>)}</div> : null}
        <div className="small muted" suppressHydrationWarning style={{ marginTop: 18, textAlign: "center" }}>Accrual basis · generated {new Date().toLocaleString()}</div>
      </div>
    </div>
  );
}
