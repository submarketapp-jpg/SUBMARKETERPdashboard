"use client";
// Deal & loan calculators — Rehab Calculator, Amortization Schedule,
// Calculate APR, Interest Only, Calculate Yield, Final Payment (balloon),
// Current Balance, Underwriting/Deal Scoring (flip), Equity & Yield /
// Cash Flow Waterfall (rental) and DCF Valuation. Pure client-side math;
// results hand off to Loan Application / Opportunity create forms.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, Legend } from "recharts";
import { Plus, Trash2, Printer } from "lucide-react";
import { money, money0 } from "@/components/ui";

const TABS: { id: string; label: string; group: string }[] = [
  { id: "flip", label: "Fix & flip", group: "Deal analysis" },
  { id: "rental", label: "Rental / BRRRR", group: "Deal analysis" },
  { id: "rehab", label: "Rehab estimate", group: "Deal analysis" },
  { id: "dcf", label: "DCF valuation", group: "Deal analysis" },
  { id: "amortization", label: "Amortization", group: "Loans" },
  { id: "interest-only", label: "Interest only", group: "Loans" },
  { id: "balloon", label: "Balloon payment", group: "Loans" },
  { id: "apr", label: "APR", group: "Loans" },
  { id: "balance", label: "Current balance", group: "Loans" },
  { id: "yield", label: "Note yield", group: "Loans" },
];

// ---------- math ----------
export function pmt(principal: number, annualRate: number, months: number) {
  if (months <= 0) return 0;
  const r = annualRate / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}
export function balanceAfter(principal: number, annualRate: number, months: number, paid: number) {
  const r = annualRate / 100 / 12;
  const p = pmt(principal, annualRate, months);
  if (r === 0) return Math.max(0, principal - p * paid);
  return Math.max(0, principal * Math.pow(1 + r, paid) - (p * (Math.pow(1 + r, paid) - 1)) / r);
}
// Monthly rate that makes the PV of `payments` equal `pv` (bisection).
function solveRate(pv: number, payment: number, n: number, balloon = 0) {
  let lo = 0, hi = 1;
  const f = (r: number) => (r === 0 ? payment * n + balloon : (payment * (1 - Math.pow(1 + r, -n))) / r + balloon * Math.pow(1 + r, -n)) - pv;
  if (f(0) < 0) return 0;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
export function irr(flows: number[]) {
  const npv = (r: number) => flows.reduce((s, c, i) => s + c / Math.pow(1 + r, i), 0);
  let lo = -0.99, hi = 10;
  if (npv(lo) * npv(hi) > 0) return NaN;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}
const pct = (n: number, d = 2) => (Number.isFinite(n) ? `${n.toFixed(d)}%` : "—");
const usd = (n: number) => money(Math.round(n * 100));
const usd0 = (n: number) => money0(Math.round(n * 100));

// ---------- shared UI ----------
function Num({ label, value, onChange, prefix, suffix, step = "any", hint }: { label: string; value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; step?: string; hint?: string }) {
  const id = `calc-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="calc-input">
        {prefix && <span className="affix">{prefix}</span>}
        <input id={id} className="input num" type="number" step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} />
        {suffix && <span className="affix">{suffix}</span>}
      </div>
      {hint && <span className="desc">{hint}</span>}
    </div>
  );
}
function Result({ label, value, tone, big }: { label: string; value: ReactNode; tone?: "good" | "bad"; big?: boolean }) {
  return (
    <div className={`calc-res ${big ? "big" : ""} ${tone ?? ""}`}>
      <div className="lbl">{label}</div>
      <div className="val">{value}</div>
    </div>
  );
}
function Layout({ inputs, results, extra, actions }: { inputs: ReactNode; results: ReactNode; extra?: ReactNode; actions?: ReactNode }) {
  return (
    <>
      <div className="calc-grid">
        <section className="card card-pad calc-inputs" aria-label="Inputs">{inputs}</section>
        <section className="card card-pad calc-results" aria-label="Results" aria-live="polite">
          {results}
          {actions && <div className="row-flex no-print" style={{ marginTop: 16, flexWrap: "wrap" }}>{actions}</div>}
        </section>
      </div>
      {extra}
    </>
  );
}
function useNums<T extends Record<string, number>>(init: T) {
  const [v, setV] = useState<T>(init);
  const bind = (k: keyof T) => ({ value: v[k], onChange: (n: number) => setV((s) => ({ ...s, [k]: n })) });
  return [v, bind] as const;
}

// ---------- screen ----------
export default function Calculators() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab")! : "flip";
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Calculators</h1>
          <div className="sub">Underwrite deals and price loans. Results can start a loan application or an opportunity.</div>
        </div>
        <button className="btn no-print" onClick={() => window.print()}><Printer size={15} /> Print</button>
      </div>
      <div className="calc-tabs no-print" role="tablist">
        {["Deal analysis", "Loans"].map((g) => (
          <div key={g} className="calc-tabgroup">
            <span className="small muted">{g}</span>
            <div className="seg">
              {TABS.filter((t) => t.group === g).map((t) => (
                <button key={t.id} role="tab" aria-selected={t.id === tab} className={t.id === tab ? "on" : ""} onClick={() => router.replace(`/app/calculators?tab=${t.id}`)}>{t.label}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <h2 className="calc-title">{current.label}</h2>
      {tab === "amortization" && <Amortization />}
      {tab === "interest-only" && <InterestOnly />}
      {tab === "balloon" && <Balloon />}
      {tab === "apr" && <Apr />}
      {tab === "balance" && <Balance />}
      {tab === "yield" && <NoteYield />}
      {tab === "rehab" && <Rehab />}
      {tab === "flip" && <Flip />}
      {tab === "rental" && <Rental />}
      {tab === "dcf" && <Dcf />}
    </div>
  );
}

const applyHref = (amount: number, rate: number, months: number) =>
  `/app/apply-loan?${new URLSearchParams({ loan_amount: String(Math.round(amount * 100)), rate_of_interest: String(rate), repayment_periods: String(months) })}`;

function Amortization() {
  const [v, b] = useNums({ principal: 250000, rate: 7.25, years: 30, extra: 0 });
  const [view, setView] = useState<"year" | "month">("year");
  const sched = useMemo(() => {
    const n = Math.round(v.years * 12), r = v.rate / 100 / 12, p = pmt(v.principal, v.rate, n);
    let bal = v.principal;
    const rows: { m: number; pay: number; int: number; prin: number; bal: number }[] = [];
    for (let m = 1; m <= n && bal > 0.005; m++) {
      const int = bal * r;
      const prin = Math.min(bal, p - int + v.extra);
      bal -= prin;
      rows.push({ m, pay: int + prin, int, prin, bal: Math.max(0, bal) });
    }
    return { p, rows };
  }, [v]);
  const totalInt = sched.rows.reduce((s, r) => s + r.int, 0);
  const years = useMemo(() => {
    const out: { y: number; int: number; prin: number; bal: number }[] = [];
    sched.rows.forEach((r) => {
      const y = Math.ceil(r.m / 12);
      if (!out[y - 1]) out[y - 1] = { y, int: 0, prin: 0, bal: 0 };
      out[y - 1].int += r.int; out[y - 1].prin += r.prin; out[y - 1].bal = r.bal;
    });
    return out;
  }, [sched]);
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Loan amount" prefix="$" {...b("principal")} />
        <Num label="Interest rate" suffix="%" {...b("rate")} />
        <Num label="Term" suffix="years" {...b("years")} />
        <Num label="Extra principal per month" prefix="$" {...b("extra")} hint="Pays the loan off early; the schedule shortens." />
      </div>}
      results={<>
        <Result big label="Monthly payment (P&I)" value={usd(sched.p + v.extra)} />
        <div className="calc-res-grid">
          <Result label="Total interest" value={usd0(totalInt)} />
          <Result label="Total paid" value={usd0(v.principal + totalInt)} />
          <Result label="Payoff" value={`${Math.floor(sched.rows.length / 12)} yr ${sched.rows.length % 12} mo`} />
          <Result label="Payments" value={sched.rows.length} />
        </div>
      </>}
      actions={<Link className="btn primary" href={applyHref(v.principal, v.rate, Math.round(v.years * 12))}>Apply for this loan</Link>}
      extra={<>
        <section className="card card-pad" style={{ marginTop: 16 }}>
          <div className="card-head"><h3 className="card-title">Balance over time</h3></div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={years}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line-soft)" />
                <XAxis dataKey="y" tickFormatter={(y) => `Yr ${y}`} fontSize={12} />
                <YAxis tickFormatter={(n) => `$${Math.round(n / 1000)}k`} fontSize={12} width={60} />
                <Tooltip formatter={(n) => usd0(Number(n))} labelFormatter={(y) => `Year ${y}`} />
                <Area dataKey="bal" name="Balance" stroke="#0077c5" fill="#0077c5" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card-pad card-head" style={{ marginBottom: 0 }}>
            <h3 className="card-title">Schedule</h3>
            <div className="seg sm"><button className={view === "year" ? "on" : ""} onClick={() => setView("year")}>Yearly</button><button className={view === "month" ? "on" : ""} onClick={() => setView("month")}>Monthly</button></div>
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflow: "auto" }}>
            <table className="tbl">
              <thead><tr><th>{view === "year" ? "Year" : "Payment"}</th><th className="right">Principal</th><th className="right">Interest</th><th className="right">Balance</th></tr></thead>
              <tbody>
                {(view === "year" ? years.map((y) => ({ k: y.y, prin: y.prin, int: y.int, bal: y.bal })) : sched.rows.map((r) => ({ k: r.m, prin: r.prin, int: r.int, bal: r.bal }))).map((r) => (
                  <tr key={r.k}><td>{r.k}</td><td className="right num">{usd(r.prin)}</td><td className="right num">{usd(r.int)}</td><td className="right num">{usd(r.bal)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>}
    />
  );
}

function InterestOnly() {
  const [v, b] = useNums({ principal: 300000, rate: 10, io: 12, amort: 0 });
  const io = (v.principal * v.rate) / 100 / 12;
  const after = v.amort > 0 ? pmt(v.principal, v.rate, v.amort) : 0;
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Loan amount" prefix="$" {...b("principal")} />
        <Num label="Interest rate" suffix="%" {...b("rate")} />
        <Num label="Interest-only period" suffix="months" {...b("io")} />
        <Num label="Amortizing period after" suffix="months" {...b("amort")} hint="0 = full balance due at the end (typical hard-money loan)." />
      </div>}
      results={<>
        <Result big label="Interest-only payment" value={usd(io)} />
        <div className="calc-res-grid">
          <Result label="Interest during IO period" value={usd0(io * v.io)} />
          <Result label={v.amort ? "Payment after IO period" : "Balloon at maturity"} value={v.amort ? usd(after) : usd0(v.principal)} />
          <Result label="Total interest" value={usd0(io * v.io + (v.amort ? after * v.amort - v.principal : 0))} />
        </div>
      </>}
      actions={<Link className="btn primary" href={applyHref(v.principal, v.rate, v.io + v.amort)}>Apply for this loan</Link>}
    />
  );
}

function Balloon() {
  const [v, b] = useNums({ principal: 400000, rate: 8, amortYears: 30, balloonMonths: 60 });
  const p = pmt(v.principal, v.rate, v.amortYears * 12);
  const bal = balanceAfter(v.principal, v.rate, v.amortYears * 12, v.balloonMonths);
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Loan amount" prefix="$" {...b("principal")} />
        <Num label="Interest rate" suffix="%" {...b("rate")} />
        <Num label="Amortization" suffix="years" {...b("amortYears")} />
        <Num label="Balloon due after" suffix="months" {...b("balloonMonths")} />
      </div>}
      results={<>
        <Result big label="Final (balloon) payment" value={usd(bal + p)} />
        <div className="calc-res-grid">
          <Result label="Monthly payment" value={usd(p)} />
          <Result label="Principal paid before balloon" value={usd0(v.principal - bal)} />
          <Result label="Interest paid before balloon" value={usd0(p * v.balloonMonths - (v.principal - bal))} />
        </div>
      </>}
    />
  );
}

function Apr() {
  const [v, b] = useNums({ principal: 250000, rate: 7, years: 30, points: 1, fees: 3500 });
  const n = v.years * 12;
  const p = pmt(v.principal, v.rate, n);
  const financeCharges = (v.principal * v.points) / 100 + v.fees;
  const apr = solveRate(v.principal - financeCharges, p, n) * 12 * 100;
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Loan amount" prefix="$" {...b("principal")} />
        <Num label="Note rate" suffix="%" {...b("rate")} />
        <Num label="Term" suffix="years" {...b("years")} />
        <Num label="Points" suffix="%" {...b("points")} />
        <Num label="Other prepaid finance charges" prefix="$" {...b("fees")} hint="Origination, underwriting, processing, etc." />
      </div>}
      results={<>
        <Result big label="Annual percentage rate (APR)" value={pct(apr, 3)} />
        <div className="calc-res-grid">
          <Result label="Monthly payment" value={usd(p)} />
          <Result label="Finance charges at closing" value={usd0(financeCharges)} />
          <Result label="Amount financed" value={usd0(v.principal - financeCharges)} />
        </div>
      </>}
    />
  );
}

function Balance() {
  const [v, b] = useNums({ principal: 250000, rate: 6.5, years: 30, paid: 36 });
  const n = v.years * 12;
  const bal = balanceAfter(v.principal, v.rate, n, Math.min(v.paid, n));
  const p = pmt(v.principal, v.rate, n);
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Original loan amount" prefix="$" {...b("principal")} />
        <Num label="Interest rate" suffix="%" {...b("rate")} />
        <Num label="Original term" suffix="years" {...b("years")} />
        <Num label="Payments made" suffix="months" {...b("paid")} />
      </div>}
      results={<>
        <Result big label="Current balance" value={usd(bal)} />
        <div className="calc-res-grid">
          <Result label="Monthly payment" value={usd(p)} />
          <Result label="Principal paid" value={usd0(v.principal - bal)} />
          <Result label="Payments remaining" value={Math.max(0, n - v.paid)} />
        </div>
      </>}
    />
  );
}

function NoteYield() {
  const [v, b] = useNums({ price: 80000, balance: 100000, payment: 900, months: 180, balloon: 0 });
  const r = solveRate(v.price, v.payment, v.months, v.balloon);
  const y = (Math.pow(1 + r, 12) - 1) * 100;
  return (
    <Layout
      inputs={<div className="stack">
        <Num label="Purchase price of note" prefix="$" {...b("price")} />
        <Num label="Unpaid principal balance" prefix="$" {...b("balance")} />
        <Num label="Monthly payment received" prefix="$" {...b("payment")} />
        <Num label="Payments remaining" suffix="months" {...b("months")} />
        <Num label="Balloon at end" prefix="$" {...b("balloon")} />
      </div>}
      results={<>
        <Result big label="Effective annual yield" value={pct(y)} tone={y >= 10 ? "good" : undefined} />
        <div className="calc-res-grid">
          <Result label="Nominal yield (monthly × 12)" value={pct(r * 1200)} />
          <Result label="Discount to UPB" value={pct(v.balance ? (1 - v.price / v.balance) * 100 : 0, 1)} />
          <Result label="Total cash received" value={usd0(v.payment * v.months + v.balloon)} />
        </div>
      </>}
    />
  );
}

// ---------- rehab ----------
type Line = { cat: string; qty: number; unit: number };
const REHAB_PRESETS: Record<string, Line[]> = {
  Cosmetic: [{ cat: "Interior paint", qty: 1500, unit: 2.5 }, { cat: "LVP flooring", qty: 1200, unit: 4.5 }, { cat: "Light fixtures", qty: 10, unit: 120 }, { cat: "Landscaping", qty: 1, unit: 1500 }, { cat: "Cleaning & dumpster", qty: 1, unit: 900 }],
  Moderate: [{ cat: "Interior paint", qty: 1500, unit: 2.5 }, { cat: "LVP flooring", qty: 1200, unit: 4.5 }, { cat: "Kitchen (cabinets, counters)", qty: 1, unit: 14000 }, { cat: "Bathrooms", qty: 2, unit: 6500 }, { cat: "Water heater", qty: 1, unit: 1600 }, { cat: "Roof repair", qty: 1, unit: 3500 }, { cat: "Dumpster & permits", qty: 1, unit: 1800 }],
  "Full gut": [{ cat: "Demo", qty: 1, unit: 6000 }, { cat: "Framing & drywall", qty: 1500, unit: 6 }, { cat: "Electrical rewire", qty: 1500, unit: 5 }, { cat: "Plumbing repipe", qty: 1, unit: 9000 }, { cat: "HVAC system", qty: 1, unit: 9500 }, { cat: "Roof replacement", qty: 18, unit: 550 }, { cat: "Kitchen", qty: 1, unit: 22000 }, { cat: "Bathrooms", qty: 2, unit: 9500 }, { cat: "Flooring", qty: 1500, unit: 5 }, { cat: "Paint", qty: 1500, unit: 3 }, { cat: "Permits", qty: 1, unit: 3000 }],
};
function Rehab() {
  const [lines, setLines] = useState<Line[]>(REHAB_PRESETS.Moderate);
  const [cont, setCont] = useState(10);
  const sub = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const total = sub * (1 + cont / 100);
  const upd = (i: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: k === "cat" ? v : Number(v) } : l)));
  return (
    <>
      <div className="row-flex no-print" style={{ marginBottom: 12 }}>
        <span className="small muted">Start from:</span>
        {Object.keys(REHAB_PRESETS).map((k) => <button key={k} className="btn sm" onClick={() => setLines(REHAB_PRESETS[k])}>{k}</button>)}
      </div>
      <div className="calc-grid">
        <section className="card">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Line item</th><th className="right" style={{ width: 110 }}>Qty</th><th className="right" style={{ width: 130 }}>Unit cost</th><th className="right" style={{ width: 130 }}>Amount</th><th style={{ width: 40 }} /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td><input className="input sm" aria-label="Line item" value={l.cat} onChange={(e) => upd(i, "cat", e.target.value)} /></td>
                    <td><input className="input sm num right" aria-label="Quantity" type="number" value={l.qty} onChange={(e) => upd(i, "qty", e.target.value)} /></td>
                    <td><input className="input sm num right" aria-label="Unit cost" type="number" value={l.unit} onChange={(e) => upd(i, "unit", e.target.value)} /></td>
                    <td className="right num">{usd0(l.qty * l.unit)}</td>
                    <td><button className="icon-btn" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-pad no-print"><button className="btn sm" onClick={() => setLines((ls) => [...ls, { cat: "", qty: 1, unit: 0 }])}><Plus size={14} /> Add line</button></div>
        </section>
        <section className="card card-pad calc-results">
          <Num label="Contingency" suffix="%" value={cont} onChange={setCont} />
          <div style={{ height: 12 }} />
          <Result big label="Total rehab budget" value={usd0(total)} />
          <div className="calc-res-grid">
            <Result label="Subtotal" value={usd0(sub)} />
            <Result label="Contingency" value={usd0(total - sub)} />
          </div>
          <div className="row-flex no-print" style={{ marginTop: 16 }}>
            <Link className="btn primary" href={`/app/calculators?tab=flip&rehab=${Math.round(total)}`}>Use in flip analysis</Link>
          </div>
        </section>
      </div>
    </>
  );
}

// ---------- flip ----------
function Flip() {
  const params = useSearchParams();
  const [v, b] = useNums({ arv: 260000, price: 150000, rehab: Number(params.get("rehab") ?? 45000) || 45000, months: 6, holdMo: 650, buyClose: 2, sellClose: 8, ltc: 85, rate: 11, points: 2 });
  const loan = ((v.price + v.rehab) * v.ltc) / 100;
  const points = (loan * v.points) / 100;
  const interest = (loan * v.rate) / 100 / 12 * v.months;
  const buyCosts = (v.price * v.buyClose) / 100;
  const sellCosts = (v.arv * v.sellClose) / 100;
  const holding = v.holdMo * v.months;
  const allIn = v.price + v.rehab + buyCosts + holding + interest + points + sellCosts;
  const profit = v.arv - allIn;
  const cash = v.price + v.rehab + buyCosts + points + holding + interest - loan;
  const roi = cash > 0 ? (profit / cash) * 100 : NaN;
  const annual = Number.isFinite(roi) && v.months > 0 ? roi * (12 / v.months) : NaN;
  const mao = v.arv * 0.7 - v.rehab;
  const margin = v.arv ? (profit / v.arv) * 100 : 0;
  const score = Math.max(0, Math.min(100, Math.round((margin >= 15 ? 40 : (margin / 15) * 40) + (v.price <= mao ? 30 : Math.max(0, 30 - ((v.price - mao) / Math.max(mao, 1)) * 100)) + (Number.isFinite(roi) ? Math.min(30, roi) : 0))));
  const grade = score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : score >= 35 ? "D" : "F";
  const costs = [
    { name: "Purchase", v: v.price }, { name: "Rehab", v: v.rehab }, { name: "Buy closing", v: buyCosts }, { name: "Holding", v: holding },
    { name: "Interest", v: interest }, { name: "Points", v: points }, { name: "Sell closing", v: sellCosts },
  ];
  return (
    <Layout
      inputs={<div className="grid c2" style={{ gap: 12 }}>
        <Num label="After repair value (ARV)" prefix="$" {...b("arv")} />
        <Num label="Purchase price" prefix="$" {...b("price")} />
        <Num label="Rehab budget" prefix="$" {...b("rehab")} hint="Build one on the Rehab estimate tab." />
        <Num label="Hold time" suffix="months" {...b("months")} />
        <Num label="Holding costs / month" prefix="$" {...b("holdMo")} hint="Taxes, insurance, utilities." />
        <Num label="Buy closing costs" suffix="%" {...b("buyClose")} />
        <Num label="Sell closing costs" suffix="%" {...b("sellClose")} hint="Commissions + seller closing." />
        <Num label="Loan to cost" suffix="%" {...b("ltc")} />
        <Num label="Loan rate" suffix="%" {...b("rate")} />
        <Num label="Points" suffix="%" {...b("points")} />
      </div>}
      results={<>
        <div className="row-flex" style={{ alignItems: "stretch", gap: 12 }}>
          <div style={{ flex: 1 }}><Result big label="Net profit" value={usd0(profit)} tone={profit > 0 ? "good" : "bad"} /></div>
          <div className={`deal-grade g-${grade}`} aria-label={`Deal score ${score}, grade ${grade}`}><span>{grade}</span><small>{score}/100</small></div>
        </div>
        <div className="calc-res-grid">
          <Result label="Cash needed" value={usd0(cash)} />
          <Result label="Cash-on-cash ROI" value={pct(roi, 1)} />
          <Result label="Annualized ROI" value={pct(annual, 1)} />
          <Result label="Profit margin (of ARV)" value={pct(margin, 1)} />
          <Result label="70% rule max offer" value={usd0(mao)} tone={v.price <= mao ? "good" : "bad"} />
          <Result label="Loan amount" value={usd0(loan)} />
        </div>
      </>}
      actions={<>
        <Link className="btn primary" href={applyHref(loan, v.rate, v.months)}>Apply for a fix & flip loan</Link>
        <Link className="btn" href={`/app/opportunity/new?${new URLSearchParams({ opportunity_amount: String(Math.round(v.price * 100)) })}`}>Save as opportunity</Link>
      </>}
      extra={<section className="card card-pad" style={{ marginTop: 16 }}>
        <div className="card-head"><h3 className="card-title">Where the money goes</h3><span className="small muted">All-in cost {usd0(allIn)} vs ARV {usd0(v.arv)}</span></div>
        <div style={{ height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={costs} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line-soft)" />
              <XAxis type="number" tickFormatter={(n) => `$${Math.round(n / 1000)}k`} fontSize={12} />
              <YAxis type="category" dataKey="name" width={90} fontSize={12} />
              <Tooltip formatter={(n) => usd0(Number(n))} />
              <Bar dataKey="v" name="Cost" fill="#0077c5" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>}
    />
  );
}

// ---------- rental ----------
function Rental() {
  const [v, b] = useNums({ price: 180000, closing: 4000, rehab: 15000, down: 25, rate: 7.5, years: 30, rent: 1850, other: 0, vacancy: 6, taxes: 2400, insurance: 1300, mgmt: 8, maint: 5, capex: 5, hoa: 0, appreciation: 3, rentGrowth: 2.5, arv: 215000 });
  const loan = (v.price * (100 - v.down)) / 100;
  const debt = pmt(loan, v.rate, v.years * 12) * 12;
  const gross = (v.rent + v.other) * 12;
  const egi = gross * (1 - v.vacancy / 100);
  const opex = v.taxes + v.insurance + v.hoa * 12 + (egi * (v.mgmt + v.maint + v.capex)) / 100;
  const noi = egi - opex;
  const cf = noi - debt;
  const cash = v.price - loan + v.closing + v.rehab;
  const coc = cash > 0 ? (cf / cash) * 100 : NaN;
  const cap = v.price ? (noi / v.price) * 100 : 0;
  const dscr = debt ? noi / debt : NaN;
  const years = Array.from({ length: 10 }, (_, i) => {
    const y = i + 1;
    const g = Math.pow(1 + v.rentGrowth / 100, i);
    const n = noi * g;
    const value = v.arv * Math.pow(1 + v.appreciation / 100, y);
    const bal = balanceAfter(loan, v.rate, v.years * 12, y * 12);
    return { y, cf: n - debt, equity: value - bal, value, bal };
  });
  const flows = [-cash, ...years.map((r, i) => r.cf + (i === 9 ? r.equity * (1 - 0.07) : 0))];
  const tenYrIrr = irr(flows) * 100;
  return (
    <Layout
      inputs={<div className="grid c2" style={{ gap: 12 }}>
        <Num label="Purchase price" prefix="$" {...b("price")} />
        <Num label="After repair value" prefix="$" {...b("arv")} />
        <Num label="Closing costs" prefix="$" {...b("closing")} />
        <Num label="Rehab" prefix="$" {...b("rehab")} />
        <Num label="Down payment" suffix="%" {...b("down")} />
        <Num label="Interest rate" suffix="%" {...b("rate")} />
        <Num label="Monthly rent" prefix="$" {...b("rent")} />
        <Num label="Other income / month" prefix="$" {...b("other")} />
        <Num label="Vacancy" suffix="%" {...b("vacancy")} />
        <Num label="Property taxes / year" prefix="$" {...b("taxes")} />
        <Num label="Insurance / year" prefix="$" {...b("insurance")} />
        <Num label="HOA / month" prefix="$" {...b("hoa")} />
        <Num label="Management" suffix="% of rent" {...b("mgmt")} />
        <Num label="Maintenance" suffix="% of rent" {...b("maint")} />
        <Num label="CapEx reserve" suffix="% of rent" {...b("capex")} />
        <Num label="Appreciation" suffix="% / yr" {...b("appreciation")} />
      </div>}
      results={<>
        <Result big label="Monthly cash flow" value={usd0(cf / 12)} tone={cf > 0 ? "good" : "bad"} />
        <div className="calc-res-grid">
          <Result label="Net operating income" value={usd0(noi)} />
          <Result label="Cap rate" value={pct(cap)} />
          <Result label="Cash-on-cash return" value={pct(coc)} />
          <Result label="DSCR" value={Number.isFinite(dscr) ? dscr.toFixed(2) : "—"} tone={dscr >= 1.25 ? "good" : dscr < 1 ? "bad" : undefined} />
          <Result label="Cash invested" value={usd0(cash)} />
          <Result label="10-year IRR" value={pct(tenYrIrr, 1)} />
          <Result label="Gross rent multiplier" value={gross ? (v.price / gross).toFixed(1) : "—"} />
          <Result label="1% rule" value={v.price ? pct((v.rent / v.price) * 100) : "—"} tone={v.rent >= v.price / 100 ? "good" : undefined} />
        </div>
      </>}
      actions={<Link className="btn primary" href={applyHref(loan, v.rate, v.years * 12)}>Apply for a rental (DSCR) loan</Link>}
      extra={<section className="card card-pad" style={{ marginTop: 16 }}>
        <div className="card-head"><h3 className="card-title">Equity & cash flow — 10 years</h3></div>
        <div style={{ height: 260 }}>
          <ResponsiveContainer>
            <BarChart data={years}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line-soft)" />
              <XAxis dataKey="y" tickFormatter={(y) => `Yr ${y}`} fontSize={12} />
              <YAxis tickFormatter={(n) => `$${Math.round(n / 1000)}k`} fontSize={12} width={60} />
              <Tooltip formatter={(n) => usd0(Number(n))} labelFormatter={(y) => `Year ${y}`} />
              <Legend />
              <Bar dataKey="equity" name="Equity" fill="#2ca01c" radius={[4, 4, 0, 0]} />
              <Bar dataKey="cf" name="Annual cash flow" fill="#0077c5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>}
    />
  );
}

// ---------- DCF ----------
function Dcf() {
  const [v, b] = useNums({ price: 2500000, capex: 150000, noi: 185000, growth: 3, years: 7, exitCap: 7.25, discount: 10, sellCost: 3, debt: 0, rate: 6.75 });
  const rows = Array.from({ length: Math.max(1, Math.min(30, Math.round(v.years))) }, (_, i) => {
    const y = i + 1;
    const noi = v.noi * Math.pow(1 + v.growth / 100, i);
    const ds = v.debt ? pmt(v.debt, v.rate, 360) * 12 : 0;
    return { y, noi, ds, cf: noi - ds };
  });
  const last = rows[rows.length - 1];
  const exitNoi = last.noi * (1 + v.growth / 100);
  const exitValue = v.exitCap ? exitNoi / (v.exitCap / 100) : 0;
  const loanBal = v.debt ? balanceAfter(v.debt, v.rate, 360, rows.length * 12) : 0;
  const netSale = exitValue * (1 - v.sellCost / 100) - loanBal;
  const equity = v.price + v.capex - v.debt;
  const flows = [-equity, ...rows.map((r, i) => r.cf + (i === rows.length - 1 ? netSale : 0))];
  const disc = v.discount / 100;
  const npv = flows.reduce((s, c, i) => s + c / Math.pow(1 + disc, i), 0);
  const i = irr(flows) * 100;
  const em = equity ? flows.slice(1).reduce((s, c) => s + c, 0) / equity : NaN;
  return (
    <Layout
      inputs={<div className="grid c2" style={{ gap: 12 }}>
        <Num label="Purchase price" prefix="$" {...b("price")} />
        <Num label="Initial CapEx" prefix="$" {...b("capex")} />
        <Num label="Year-1 NOI" prefix="$" {...b("noi")} />
        <Num label="NOI growth" suffix="% / yr" {...b("growth")} />
        <Num label="Hold period" suffix="years" {...b("years")} />
        <Num label="Exit cap rate" suffix="%" {...b("exitCap")} />
        <Num label="Discount rate" suffix="%" {...b("discount")} />
        <Num label="Cost of sale" suffix="%" {...b("sellCost")} />
        <Num label="Loan amount" prefix="$" {...b("debt")} hint="30-year amortization." />
        <Num label="Loan rate" suffix="%" {...b("rate")} />
      </div>}
      results={<>
        <Result big label="Net present value" value={usd0(npv)} tone={npv >= 0 ? "good" : "bad"} />
        <div className="calc-res-grid">
          <Result label="Levered IRR" value={pct(i, 1)} />
          <Result label="Equity multiple" value={Number.isFinite(em) ? `${em.toFixed(2)}x` : "—"} />
          <Result label="Going-in cap rate" value={pct(v.price ? (v.noi / v.price) * 100 : 0)} />
          <Result label="Exit value" value={usd0(exitValue)} />
        </div>
      </>}
      extra={<section className="card" style={{ marginTop: 16 }}>
        <div className="card-pad"><h3 className="card-title">Cash flow waterfall</h3></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Year</th><th className="right">NOI</th><th className="right">Debt service</th><th className="right">Sale proceeds</th><th className="right">Cash flow</th><th className="right">Present value</th></tr></thead>
            <tbody>
              <tr><td>0</td><td /><td /><td /><td className="right num">{usd0(-equity)}</td><td className="right num">{usd0(-equity)}</td></tr>
              {rows.map((r, k) => {
                const sale = k === rows.length - 1 ? netSale : 0;
                return <tr key={r.y}><td>{r.y}</td><td className="right num">{usd0(r.noi)}</td><td className="right num">{usd0(-r.ds)}</td><td className="right num">{sale ? usd0(sale) : ""}</td><td className="right num">{usd0(r.cf + sale)}</td><td className="right num">{usd0((r.cf + sale) / Math.pow(1 + disc, r.y))}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>}
    />
  );
}
