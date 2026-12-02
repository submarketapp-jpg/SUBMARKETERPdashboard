"use client";
// Business overview — adapted from "dashbord overview.html": Create-actions
// chips + "Show all" drawer, a "Customize" drawer (show/hide + reorder
// widgets, saved per user), and the "Business at a glance" widgets wired to
// /api/overview (GL-backed).
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Settings2, ChevronDown, ChevronUp, Landmark, ArrowUpRight, ArrowDownRight, Building2, HandCoins, Target, Users, ListChecks, Activity, Sparkles } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from "recharts";
import { api, useApi, money, money0, Drawer, Loading, ago, fmtDate, Pill } from "@/components/ui";
import { CREATE_ACTIONS, docHref } from "@/nav";
import { MarketWidget, VerifyWidget } from "@/components/widgets";

type Ov = {
  invoices: { overdue: number; overdue_count: number; not_due: number; not_due_count: number; paid_30: number; paid_30_count: number; draft: number; draft_count: number; deposited_30: number };
  banks: { name: string; account_name: string; account_type: string; balance: number }[];
  pl: { root_type: string; m: string; amt: number }[];
  expenses: { label: string; amt: number }[];
  cash: { m: string; money_in: number; money_out: number }[];
  bills: { overdue: number; open: number; open_count: number };
  properties: { total: number; active: number; value: number; debt: number };
  loans: { total: number; principal: number; outstanding: number };
  loan_applications: { total: number; open: number };
  deals: { total: number; pipeline: number };
  leads: { total: number; new_30: number };
  tasks: { name: string; subject: string; status: string; exp_end_date: string; priority: string }[];
  recent: { doctype: string; name: string; action: string; actor: string; created_at: string }[];
};

const WIDGETS = [
  { id: "market", label: "Properties for sale near you", span: 2 },
  { id: "verify", label: "Verification", span: 1 },
  { id: "funnel", label: "Sales & get paid funnel", span: 2 },
  { id: "banks", label: "Bank accounts", span: 1 },
  { id: "pl", label: "Profit & loss", span: 1 },
  { id: "expenses", label: "Expenses", span: 1 },
  { id: "cash", label: "Cash flow", span: 1 },
  { id: "invoices", label: "Invoices", span: 1 },
  { id: "bills", label: "Bills to pay", span: 1 },
  { id: "portfolio", label: "Real estate portfolio", span: 1 },
  { id: "lending", label: "Lending", span: 1 },
  { id: "pipeline", label: "Deals & leads", span: 1 },
  { id: "tasks", label: "Tasks", span: 1 },
  { id: "activity", label: "Recent activity", span: 1 },
] as const;
export type WId = (typeof WIDGETS)[number]["id"];
const DEFAULT_CHIPS_ALL = ["Sales receipt", "Receive payment", "Invoice", "Record expense", "Bank deposit", "Apply for loan", "Search properties"];
type Prefs = { order: WId[]; hidden: WId[]; chips: string[] };
const ALL_ACTIONS = CREATE_ACTIONS.flatMap((g) => g.items);
const COLORS = ["#0077c5", "#2ca01c", "#ff8000", "#8d6bd8", "#00a6a4", "#d52b1e", "#716d67"];

// prefKey/defaults let the same customizable board serve as the Accounting
// overview (Accounting overview.html) with its own saved layout.
export default function Dashboard({ prefKey = "dashboard", defaultWidgets, defaultChips, title }: { prefKey?: string; defaultWidgets?: WId[]; defaultChips?: string[]; title?: string } = {}) {
  const { data, error } = useApi<Ov>("/api/overview");
  const prefsRes = useApi<{ value: Prefs | null }>(`/api/prefs?key=${prefKey}`);
  const DEFAULT_CHIPS = defaultChips ?? DEFAULT_CHIPS_ALL;
  const DEFAULT_PREFS: Prefs = { order: WIDGETS.map((w) => w.id), hidden: defaultWidgets ? WIDGETS.map((w) => w.id).filter((id) => !defaultWidgets.includes(id)) : [], chips: DEFAULT_CHIPS };
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [drawer, setDrawer] = useState<null | "all" | "customize">(null);
  useEffect(() => {
    const v = prefsRes.data?.value;
    if (v) setPrefs({ order: [...v.order.filter((id) => WIDGETS.some((w) => w.id === id)), ...WIDGETS.map((w) => w.id).filter((id) => !v.order.includes(id))], hidden: v.hidden ?? [], chips: v.chips?.length ? v.chips : DEFAULT_CHIPS });
  }, [prefsRes.data]);
  const savePrefs = (p: Prefs) => { setPrefs(p); api("/api/prefs", { method: "PUT", json: { key: prefKey, value: p } }).catch(() => {}); };
  const chips = prefs.chips.map((l) => ALL_ACTIONS.find((a) => a.label === l)).filter(Boolean) as { label: string; href: string }[];
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id));

  return (
    <div style={{ minHeight: "100%", background: "var(--canvas)" }}>
      <div style={{ background: "var(--surface)", borderBottom: "1px solid var(--line)", padding: "14px 28px 18px" }}>
        <div className="row-flex" style={{ justifyContent: title ? "space-between" : "flex-end" }}>
          {title && <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500 }}>{title}</h1>}
          <button className="btn ghost sm" style={{ color: "var(--text-2)" }} onClick={() => setDrawer("customize")}><Settings2 size={16} /> Customize</button>
        </div>
        <div className="create-chips" style={{ marginTop: 6 }}>
          <span className="label">Create actions</span>
          {chips.map((c) => <Link key={c.label} className="btn pill sm" href={c.href}>{chipLabel(c.label)}</Link>)}
          <button className="link-btn" style={{ fontWeight: 600 }} onClick={() => setDrawer("all")}>Show all</button>
        </div>
      </div>
      <div className="page wide" style={{ paddingTop: 22 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 14px" }}>Business at a glance</h2>
        {error && <div className="alert error">{error}</div>}
        {!data ? <Loading rows={6} /> : (
          <div className="dash-grid">
            {visible.map((id) => {
              const w = WIDGETS.find((x) => x.id === id)!;
              return <div key={id} style={{ gridColumn: `span ${w.span}` }}>{renderWidget(id, data)}</div>;
            })}
          </div>
        )}
      </div>
      {drawer === "all" && (
        <Drawer title="Create actions" onClose={() => setDrawer(null)}>
          <p className="small muted mt0">Everything you can start from here. Pin favorites to the dashboard from Customize.</p>
          {CREATE_ACTIONS.map((g) => (
            <div key={g.group} className="mb16">
              <h4 className="card-title mb8">{g.group}</h4>
              <div className="create-chips">{g.items.map((i) => <Link key={i.label} className="btn pill sm" href={i.href} onClick={() => setDrawer(null)}>{i.label}</Link>)}</div>
            </div>
          ))}
        </Drawer>
      )}
      {drawer === "customize" && <Customize prefs={prefs} defaults={DEFAULT_PREFS} onChange={savePrefs} onClose={() => setDrawer(null)} />}
    </div>
  );
}

function chipLabel(l: string) {
  const map: Record<string, string> = { "Sales receipt": "Create sales receipt", "Receive payment": "Get paid", Invoice: "Create invoice", "Bank deposit": "Add bank deposit" };
  return map[l] ?? l;
}

function Customize({ prefs, onChange, onClose, defaults }: { prefs: Prefs; onChange: (p: Prefs) => void; onClose: () => void; defaults: Prefs }) {
  const move = (i: number, d: number) => {
    const o = [...prefs.order];
    const j = i + d;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    onChange({ ...prefs, order: o });
  };
  return (
    <Drawer title="Customize your dashboard" onClose={onClose} footer={<><button className="btn" onClick={() => onChange(defaults)}>Reset to default</button><span className="spacer" /><button className="btn primary" onClick={onClose}>Done</button></>}>
      <h4 className="card-title mb8">Widgets</h4>
      <p className="small muted mt0">Turn widgets on or off and change their order.</p>
      <div className="stack" style={{ gap: 6 }}>
        {prefs.order.map((id, i) => {
          const w = WIDGETS.find((x) => x.id === id)!;
          const on = !prefs.hidden.includes(id);
          return (
            <div key={id} className="row-flex" style={{ border: "1px solid var(--line)", borderRadius: 4, padding: "8px 10px", gap: 10 }}>
              <button className="switch" role="switch" aria-checked={on} aria-label={`Show ${w.label}`} onClick={() => onChange({ ...prefs, hidden: on ? [...prefs.hidden, id] : prefs.hidden.filter((h) => h !== id) })} />
              <span style={{ flex: 1, color: on ? undefined : "var(--muted)" }}>{w.label}</span>
              <button className="icon-btn" aria-label={`Move ${w.label} up`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={15} /></button>
              <button className="icon-btn" aria-label={`Move ${w.label} down`} disabled={i === prefs.order.length - 1} onClick={() => move(i, 1)}><ChevronDown size={15} /></button>
            </div>
          );
        })}
      </div>
      <h4 className="card-title mb8" style={{ marginTop: 22 }}>Create action shortcuts</h4>
      <p className="small muted mt0">Choose up to 8 shortcuts for the top of the dashboard.</p>
      {CREATE_ACTIONS.map((g) => (
        <div key={g.group} className="mb8">
          <div className="small muted mb8">{g.group}</div>
          <div className="stack" style={{ gap: 4 }}>
            {g.items.map((it) => {
              const on = prefs.chips.includes(it.label);
              return (
                <label key={it.label} className="check small">
                  <input type="checkbox" checked={on} disabled={!on && prefs.chips.length >= 8} onChange={() => onChange({ ...prefs, chips: on ? prefs.chips.filter((c) => c !== it.label) : [...prefs.chips, it.label] })} />
                  {it.label}
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </Drawer>
  );
}

function Card({ title, right, children, foot }: { title: string; right?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <section className="card card-pad dash-card">
      <div className="card-head"><h3 className="card-title">{title}</h3>{right && <span className="small muted">{right}</span>}</div>
      <div style={{ flex: 1 }}>{children}</div>
      {foot && <div style={{ marginTop: 12 }}>{foot}</div>}
    </section>
  );
}

function RangeSelect<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select className="card-range" aria-label="Period" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function renderWidget(id: WId, d: Ov) {
  switch (id) {
    case "market": return <MarketWidget />;
    case "verify": return <VerifyWidget />;
    case "funnel": return <Funnel d={d} />;
    case "banks": return <Banks d={d} />;
    case "pl": return <PL d={d} />;
    case "expenses": return <Expenses d={d} />;
    case "cash": return <Cash d={d} />;
    case "invoices": return <Invoices d={d} />;
    case "bills": return (
      <Card title="Bills to pay" foot={<Link href="/app/pay-bills">Pay bills</Link>}>
        <div className="small muted">Open bills ({d.bills.open_count})</div>
        <div className="big-num">{money(d.bills.open)}</div>
        <div className="row-flex" style={{ marginTop: 14, gap: 24 }}>
          <div><div className="small muted">Overdue</div><div style={{ fontWeight: 700, color: d.bills.overdue ? "var(--orange)" : undefined }}>{money(d.bills.overdue)}</div></div>
          <div><div className="small muted">Not due yet</div><div style={{ fontWeight: 700 }}>{money(d.bills.open - d.bills.overdue)}</div></div>
        </div>
      </Card>
    );
    case "portfolio": return (
      <Card title="Real estate portfolio" foot={<Link href="/app/map">Search properties on the map</Link>}>
        <div className="row-flex" style={{ gap: 10 }}><Building2 size={18} color="var(--blue)" /><span className="small muted">{d.properties.total} properties · {d.properties.active} active</span></div>
        <div className="big-num" style={{ marginTop: 6 }}>{money0(d.properties.value)}</div>
        <div className="small muted">Estimated value</div>
        <div className="row-flex" style={{ marginTop: 12, gap: 24 }}>
          <div><div className="small muted">Mortgage debt</div><div style={{ fontWeight: 700 }}>{money0(d.properties.debt)}</div></div>
          <div><div className="small muted">Equity</div><div style={{ fontWeight: 700, color: "var(--green)" }}>{money0(d.properties.value - d.properties.debt)}</div></div>
        </div>
      </Card>
    );
    case "lending": return (
      <Card title="Lending" foot={<div className="row-flex" style={{ gap: 16 }}><Link href="/app/loan-dashboard">Loan dashboard</Link><Link href="/app/apply-loan">Apply for loan</Link></div>}>
        <div className="row-flex" style={{ gap: 10 }}><HandCoins size={18} color="var(--blue)" /><span className="small muted">{d.loans.total} loans · {d.loan_applications.open} open applications</span></div>
        <div className="big-num" style={{ marginTop: 6 }}>{money0(d.loans.outstanding)}</div>
        <div className="small muted">Outstanding principal</div>
        <div style={{ marginTop: 12 }}><div className="small muted">Total committed</div><div style={{ fontWeight: 700 }}>{money0(d.loans.principal)}</div></div>
      </Card>
    );
    case "pipeline": return (
      <Card title="Deals & leads" foot={<div className="row-flex" style={{ gap: 16 }}><Link href="/app/opportunity?view=kanban">Deal board</Link><Link href="/app/crm-lead">Leads</Link></div>}>
        <div className="row-flex" style={{ gap: 10 }}><Target size={18} color="var(--blue)" /><span className="small muted">{d.deals.total} open deals</span></div>
        <div className="big-num" style={{ marginTop: 6 }}>{money0(d.deals.pipeline)}</div>
        <div className="small muted">Pipeline value</div>
        <div className="row-flex" style={{ marginTop: 12, gap: 8 }}><Users size={15} color="var(--muted)" /><span className="small">{d.leads.total} leads, {d.leads.new_30} new in the last 30 days</span></div>
      </Card>
    );
    case "tasks": return (
      <Card title="Tasks" foot={<Link href="/app/task-board">Open task board</Link>}>
        {d.tasks.length === 0 ? <div className="small muted"><ListChecks size={16} style={{ verticalAlign: -3 }} /> No open tasks</div> : (
          <div className="stack" style={{ gap: 8 }}>
            {d.tasks.map((t) => (
              <Link key={t.name} href={docHref("Task", t.name)} className="row-flex" style={{ gap: 8, color: "var(--text)" }}>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.subject || t.name}</span>
                {t.exp_end_date && <span className="small muted">{fmtDate(t.exp_end_date)}</span>}
                <Pill s={t.status || "Open"} />
              </Link>
            ))}
          </div>
        )}
      </Card>
    );
    case "activity": return (
      <Card title="Recent activity">
        {d.recent.length === 0 ? <div className="small muted"><Activity size={16} style={{ verticalAlign: -3 }} /> Nothing yet</div> : (
          <ul className="timeline">
            {d.recent.map((r, i) => (
              <li key={i}><Link href={docHref(r.doctype, r.name)}>{r.doctype} {r.name}</Link> <span className="muted">{r.action.replace(/_/g, " ")}</span><div className="when">{r.actor} · {ago(r.created_at)}</div></li>
            ))}
          </ul>
        )}
      </Card>
    );
  }
}

function Funnel({ d }: { d: Ov }) {
  const i = d.invoices;
  return (
    <Card title="Sales & get paid funnel" right="Last 30 days">
      <div className="funnel">
        <div className="funnel-tile gray" style={{ borderTop: "1px solid var(--line)" }}>
          <div>Create a new payment request</div>
          <div className="small muted" style={{ margin: "4px 0 10px" }}>Start getting paid faster</div>
          <Link className="btn pill sm" href="/app/sales-invoice/new">Create invoice</Link>
        </div>
        <Link href="/app/invoices?status=unpaid" className="funnel-tile" style={{ color: "var(--text)" }}>
          <div>Not paid</div><div className="big-num">{money(i.overdue + i.not_due)}</div>
          <div className="small muted">{i.overdue_count + i.not_due_count} invoices{i.overdue ? <> · <span style={{ color: "var(--orange)" }}>{money(i.overdue)} overdue</span></> : null}</div>
        </Link>
        <Link href="/app/invoices?status=paid" className="funnel-tile" style={{ color: "var(--text)" }}>
          <div>Paid</div><div className="big-num">{money(i.paid_30)}</div><div className="small muted">{i.paid_30_count} invoices</div>
        </Link>
        <Link href="/app/banking" className="funnel-tile" style={{ color: "var(--text)" }}>
          <div>Deposited</div><div className="big-num">{money(i.deposited_30)}</div><div className="small muted">To bank accounts</div>
        </Link>
      </div>
    </Card>
  );
}

function Banks({ d }: { d: Ov }) {
  const total = d.banks.reduce((s, b) => s + Number(b.balance), 0);
  return (
    <Card title="Bank accounts" right="As of today" foot={<div className="row-flex" style={{ justifyContent: "space-between" }}><Link href="/app/banking">Connect accounts</Link><Link href="/app/chart-of-accounts?type=Bank">Go to registers</Link></div>}>
      <div className="small muted">Total bank balance</div>
      <div className="big-num">{money(total)}</div>
      <div style={{ marginTop: 10 }}>
        {d.banks.length === 0 && <div className="small muted">No bank accounts yet. <Link href="/app/setup">Set up your company</Link>.</div>}
        {d.banks.slice(0, 4).map((b) => (
          <Link key={b.name} href={`/app/chart-of-accounts/register?account=${encodeURIComponent(b.name)}`} className="row-flex" style={{ gap: 10, padding: "8px 0", borderBottom: "1px solid var(--line-soft)", color: "var(--text)" }}>
            <span style={{ width: 30, height: 30, borderRadius: "50%", background: "var(--blue-soft)", display: "grid", placeItems: "center", flex: "none" }}><Landmark size={15} color="var(--blue)" /></span>
            <span style={{ flex: 1 }}><b>{b.account_name}</b><div className="small muted">{b.account_type === "Cash" ? "Cash account" : "Bank account"}</div></span>
            <b className="num">{money(b.balance)}</b>
          </Link>
        ))}
      </div>
    </Card>
  );
}

function monthKey(offset = 0) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return d.toISOString().slice(0, 7);
}

function PL({ d }: { d: Ov }) {
  const [range, setRange] = useState<"this" | "last" | "ytd">("this");
  const months = range === "this" ? [monthKey(0)] : range === "last" ? [monthKey(-1)] : d.pl.map((p) => p.m);
  const income = d.pl.filter((p) => p.root_type === "Income" && months.includes(p.m)).reduce((s, p) => s + Number(p.amt), 0);
  const expense = -d.pl.filter((p) => p.root_type === "Expense" && months.includes(p.m)).reduce((s, p) => s + Number(p.amt), 0);
  const net = income - expense;
  const max = Math.max(income, expense, 1);
  const label = range === "ytd" ? "this year" : new Date(`${months[0] ?? monthKey(0)}-15`).toLocaleString("en-US", { month: "long" });
  return (
    <Card title="Profit & loss" right={<RangeSelect value={range} onChange={setRange} options={[["this", "This month"], ["last", "Last month"], ["ytd", "Year to date"]]} />} foot={<Link href="/app/reports/profit-and-loss"><Sparkles size={14} style={{ verticalAlign: -2 }} /> Analyze my profit & loss</Link>}>
      <div className="small">Net profit for {label}</div>
      <div className="big-num" style={{ color: net < 0 ? "var(--red)" : undefined }}>{money0(net)}</div>
      <div className="row-flex" style={{ justifyContent: "space-between", marginTop: 14 }}><b>{money0(income)}</b><span>Income</span></div>
      <div className="bar"><span style={{ width: `${(income / max) * 100}%`, background: "var(--green)" }} /></div>
      <div className="row-flex" style={{ justifyContent: "space-between", marginTop: 10 }}><b>{money0(expense)}</b><span>Expenses</span></div>
      <div className="bar"><span style={{ width: `${(expense / max) * 100}%`, background: "#00897b" }} /></div>
    </Card>
  );
}

function Expenses({ d }: { d: Ov }) {
  const total = d.expenses.reduce((s, e) => s + Number(e.amt), 0);
  return (
    <Card title="Expenses" right="Last 30 days" foot={<Link href="/app/reports/expenses-by-account">View all spending</Link>}>
      <div className="small">Spending for last 30 days</div>
      <div className="big-num">{money0(total)}</div>
      {total === 0 ? <div className="small muted" style={{ marginTop: 18 }}>No expenses recorded in the last 30 days. <Link href="/app/purchase-invoice/new?kind=expense">Record expense</Link></div> : (
        <div className="row-flex" style={{ gap: 12, marginTop: 8 }}>
          <div style={{ width: 110, height: 110 }}>
            <ResponsiveContainer><PieChart><Pie data={d.expenses.map((e) => ({ ...e, amt: Number(e.amt) }))} dataKey="amt" nameKey="label" innerRadius={30} outerRadius={52} stroke="none">{d.expenses.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie></PieChart></ResponsiveContainer>
          </div>
          <div className="stack" style={{ gap: 4, flex: 1 }}>
            {d.expenses.map((e, i) => <div key={e.label} className="small row-flex" style={{ gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 4, background: COLORS[i % COLORS.length], flex: "none" }} /><span style={{ flex: 1 }}>{e.label}</span><b>{money0(e.amt)}</b></div>)}
          </div>
        </div>
      )}
    </Card>
  );
}

function Cash({ d }: { d: Ov }) {
  const series = useMemo(() => {
    let bal = 0;
    return d.cash.map((c) => { bal += Number(c.money_in) - Number(c.money_out); return { m: new Date(`${c.m}-15`).toLocaleString("en-US", { month: "short" }), bal: bal / 100 }; });
  }, [d.cash]);
  const today = d.banks.reduce((s, b) => s + Number(b.balance), 0);
  return (
    <Card title="Cash flow" right="Last 12 months" foot={<Link href="/app/reports/cash-flow">What&apos;s driving this?</Link>}>
      <div className="small">Today&apos;s cash balance</div>
      <div className="big-num">{money0(today)}</div>
      <div style={{ height: 120, marginTop: 8 }}>
        {series.length === 0 ? <div className="small muted" style={{ paddingTop: 30 }}>Cash movement will chart here once money moves through bank accounts.</div> : (
          <ResponsiveContainer>
            <AreaChart data={series} margin={{ left: -18, right: 4, top: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e8e6e2" />
              <XAxis dataKey="m" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => `$${Number(v).toLocaleString()}`} />
              <Area dataKey="bal" stroke="#2ca01c" fill="#d8efd2" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}

function Invoices({ d }: { d: Ov }) {
  const i = d.invoices;
  const data = [{ k: "Overdue", v: i.overdue / 100 }, { k: "Not due yet", v: i.not_due / 100 }, { k: "Paid (30d)", v: i.paid_30 / 100 }];
  return (
    <Card title="Invoices" foot={<Link href="/app/invoices">View invoices</Link>}>
      <div className="row-flex" style={{ gap: 24 }}>
        <div><div className="small muted">Unpaid</div><div style={{ fontSize: 20, fontWeight: 500 }}>{money0(i.overdue + i.not_due)}</div></div>
        <div><div className="small muted">Drafts ({i.draft_count})</div><div style={{ fontSize: 20, fontWeight: 500 }}>{money0(i.draft)}</div></div>
      </div>
      <div style={{ height: 110, marginTop: 10 }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 10, right: 10 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="k" tick={{ fontSize: 11 }} width={80} axisLine={false} tickLine={false} />
            <Tooltip formatter={(v) => `$${Number(v).toLocaleString()}`} />
            <Bar dataKey="v" radius={[0, 3, 3, 0]}>{data.map((_, k) => <Cell key={k} fill={["#ff8000", "#c3bfb9", "#2ca01c"][k]} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="row-flex small" style={{ gap: 14 }}>
        <span><ArrowUpRight size={13} color="var(--orange)" /> {i.overdue_count} overdue</span>
        <span><ArrowDownRight size={13} color="var(--green)" /> {i.paid_30_count} paid</span>
      </div>
    </Card>
  );
}
