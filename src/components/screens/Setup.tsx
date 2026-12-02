"use client";
// Company setup — Frappe's Setup Wizard (company, country/currency, fiscal
// year, chart of accounts) as a QuickBooks-style guided flow for the first
// company, and Account and settings → Company for an existing one.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Building2, Landmark, Palette, Users, BookOpen, Home } from "lucide-react";
import { api, useApi, useToast, invalidate, Loading, ErrorBox } from "@/components/ui";

type Co = { name: string; abbr: string; default_currency: string; country: string; tax_id: string | null; email: string | null; phone_no: string | null; website: string | null };
const STEPS = ["Your business", "Location & books", "Contact info", "Review"];
const COUNTRIES = ["United States", "Canada", "United Kingdom", "Mexico", "Australia"];
const CURRENCIES: Record<string, string> = { "United States": "USD", Canada: "CAD", "United Kingdom": "GBP", Mexico: "MXN", Australia: "AUD" };
const ENTITY = [["llc", "LLC"], ["s_corp", "S corporation"], ["c_corp", "C corporation"], ["partnership", "Partnership"], ["sole_prop", "Sole proprietor"], ["trust", "Trust"]];
const FOCUS = ["Wholesaling", "Fix & flip", "Buy & hold rentals", "Private lending", "Development", "Property management"];
const abbrOf = (n: string) => n.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 5).toUpperCase();

export default function Setup() {
  const { data, error, loading, reload } = useApi<{ configured: boolean; companies: Co[] }>("/api/setup");
  if (error) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading || !data) return <div className="page"><Loading rows={6} /></div>;
  return data.configured ? <CompanySettings co={data.companies[0]} all={data.companies} reload={reload} /> : <Wizard />;
}

function Wizard({ addAnother, onCancel }: { addAnother?: boolean; onCancel?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const year = new Date().getFullYear();
  const [f, setF] = useState({ company_name: "", abbr: "", entity: "llc", focus: [] as string[], country: "United States", default_currency: "USD", fiscal_year_start: `${year}-01-01`, tax_id: "", email: "", phone_no: "", website: "", lending: true });
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const problems = (i: number) => {
    if (i === 0 && !f.company_name.trim()) return "Enter your business name";
    if (i === 0 && f.abbr && !/^[A-Z0-9]{2,6}$/.test(f.abbr)) return "Abbreviation must be 2–6 letters or numbers";
    if (i === 2 && f.email && !/^\S+@\S+\.\S+$/.test(f.email)) return "Enter a valid email";
    return null;
  };
  const next = () => { const p = problems(step); if (p) { setErr(p); return; } setErr(null); setStep((s) => s + 1); };
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      await api("/api/setup", { method: "POST", json: { company_name: f.company_name.trim(), abbr: f.abbr || abbrOf(f.company_name), country: f.country, default_currency: f.default_currency, fiscal_year_start: f.fiscal_year_start, tax_id: f.tax_id || undefined, email: f.email || undefined, phone_no: f.phone_no || undefined, website: f.website || undefined, domain: "Real Estate" } });
      if (f.lending && f.focus.includes("Private lending")) await api("/api/setup/lending", { method: "POST", json: {} }).catch(() => null);
      invalidate("/api/");
      toast(`${f.company_name} is ready`);
      router.push("/app");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="page wizard-page">
      <div className="page-head">
        <div>
          <h1>{addAnother ? "Add a company" : "Let's set up your business"}</h1>
          <div className="sub">We&apos;ll create your company, a real-estate chart of accounts, fiscal year, tax and cost centers.</div>
        </div>
        {onCancel && <button className="btn" onClick={onCancel}>Cancel</button>}
      </div>
      <div className="wizard">
        <ol className="wiz-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>
              <button onClick={() => i < step && setStep(i)} disabled={i > step} aria-current={i === step ? "step" : undefined}><span className="dot">{i < step ? <Check size={13} /> : i + 1}</span>{s}</button>
            </li>
          ))}
        </ol>
        <section className="card card-pad wiz-body">
          {err && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
          {step === 0 && (
            <>
              <h2 className="wiz-h">What&apos;s your business called?</h2>
              <div className="grid c2" style={{ gap: 14 }}>
                <label className="field"><span className="field-label">Business name <span className="req">*</span></span>
                  <input className="input" autoFocus value={f.company_name} onChange={(e) => { set("company_name", e.target.value); if (!f.abbr || f.abbr === abbrOf(f.company_name)) set("abbr", abbrOf(e.target.value)); }} placeholder="Submarket Holdings LLC" /></label>
                <label className="field"><span className="field-label">Abbreviation</span>
                  <input className="input" value={f.abbr} onChange={(e) => set("abbr", e.target.value.toUpperCase())} maxLength={6} /><span className="desc">Added to account names, e.g. “Cash - {f.abbr || "ABC"}”. Can&apos;t be changed later.</span></label>
                <label className="field"><span className="field-label">Entity type</span>
                  <select className="input" value={f.entity} onChange={(e) => set("entity", e.target.value)}>{ENTITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
              <div className="field-label" style={{ marginTop: 18 }}>What does your business do? <span className="muted small">(choose any)</span></div>
              <div className="multi-chips" style={{ marginTop: 8 }}>
                {FOCUS.map((x) => (
                  <label key={x} className={`chip-check ${f.focus.includes(x) ? "on" : ""}`}><input type="checkbox" checked={f.focus.includes(x)} onChange={(e) => set("focus", e.target.checked ? [...f.focus, x] : f.focus.filter((y) => y !== x))} /> {x}</label>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="wiz-h">Where do you do business?</h2>
              <div className="grid c2" style={{ gap: 14 }}>
                <label className="field"><span className="field-label">Country</span>
                  <select className="input" value={f.country} onChange={(e) => { set("country", e.target.value); set("default_currency", CURRENCIES[e.target.value] ?? "USD"); }}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="field"><span className="field-label">Home currency</span>
                  <select className="input" value={f.default_currency} onChange={(e) => set("default_currency", e.target.value)}>{["USD", "CAD", "GBP", "EUR", "MXN", "AUD"].map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="field"><span className="field-label">First month of fiscal year</span>
                  <select className="input" value={f.fiscal_year_start.slice(5, 7)} onChange={(e) => set("fiscal_year_start", `${year}-${e.target.value}-01`)}>
                    {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, "0")}>{new Date(2000, i, 1).toLocaleString("en-US", { month: "long" })}</option>)}
                  </select></label>
              </div>
              {f.focus.includes("Private lending") && (
                <label className="check-row" style={{ marginTop: 16 }}><input type="checkbox" checked={f.lending} onChange={(e) => set("lending", e.target.checked)} /> Add starter loan programs (fix & flip, DSCR, bridge, construction…) and required document checklists</label>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="wiz-h">How can customers reach you?</h2>
              <p className="small muted" style={{ marginTop: -6 }}>Shown on invoices, estimates and receipts. Optional.</p>
              <div className="grid c2" style={{ gap: 14 }}>
                <label className="field"><span className="field-label">Business email</span><input className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
                <label className="field"><span className="field-label">Phone</span><input className="input" type="tel" value={f.phone_no} onChange={(e) => set("phone_no", e.target.value)} /></label>
                <label className="field"><span className="field-label">Website</span><input className="input" value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" /></label>
                <label className="field"><span className="field-label">EIN / tax ID</span><input className="input" value={f.tax_id} onChange={(e) => set("tax_id", e.target.value)} placeholder="12-3456789" /></label>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="wiz-h">Everything look right?</h2>
              <div className="review">
                {[["Business name", f.company_name], ["Abbreviation", f.abbr || abbrOf(f.company_name)], ["Entity type", ENTITY.find((e) => e[0] === f.entity)?.[1] ?? ""], ["Focus", f.focus.join(", ") || "—"], ["Country", f.country], ["Currency", f.default_currency], ["Fiscal year starts", new Date(f.fiscal_year_start + "T00:00").toLocaleString("en-US", { month: "long", day: "numeric" })], ["Email", f.email || "—"], ["Phone", f.phone_no || "—"], ["Tax ID", f.tax_id || "—"]].map(([l, v]) => (
                  <div className="rev-row" key={l}><span className="muted">{l}</span><span>{v}</span></div>
                ))}
              </div>
              <p className="small muted" style={{ marginTop: 14 }}>We&apos;ll create a chart of accounts for real-estate investing (escrow, earnest money, properties held for resale, rental income, assignment fees, loans receivable), a fiscal year, a cost center and default accounts.</p>
            </>
          )}
          <div className="wiz-foot">
            <button className="btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}><ChevronLeft size={15} /> Back</button>
            <div className="small muted">Step {step + 1} of {STEPS.length}</div>
            {step < STEPS.length - 1 ? <button className="btn primary" onClick={next}>Next <ChevronRight size={15} /></button>
              : <button className="btn primary" disabled={busy} onClick={submit}>{busy ? "Setting up…" : "Create company"}</button>}
          </div>
        </section>
      </div>
    </div>
  );
}

function CompanySettings({ co, all, reload }: { co: Co; all: Co[]; reload: () => void }) {
  const toast = useToast();
  const [sel, setSel] = useState(co.name);
  const cur = all.find((c) => c.name === sel) ?? co;
  const [f, setF] = useState({ email: "", phone_no: "", website: "", tax_id: "" });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => { setF({ email: cur.email ?? "", phone_no: cur.phone_no ?? "", website: cur.website ?? "", tax_id: cur.tax_id ?? "" }); }, [cur]);
  const save = async () => {
    setBusy(true);
    try { await api(`/api/doc/Company/${encodeURIComponent(cur.name)}`, { method: "PATCH", json: f }); invalidate("/api/"); reload(); toast("Company saved"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const seedLending = async () => {
    try { const r = await api<{ created?: number }>("/api/setup/lending", { method: "POST", json: {} }); toast(r.created ? `Added ${r.created} lending records` : "Lending programs are already set up"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  if (adding) return <Wizard addAnother onCancel={() => setAdding(false)} />;
  const links: [string, string, string, typeof Home][] = [
    ["/app/chart-of-accounts", "Chart of accounts", "Accounts, types and opening balances", BookOpen],
    ["/app/doc-layouts", "Custom form styles", "Logo, colors and content for invoices and estimates", Palette],
    ["/app/settings/users", "Manage users", "Invite teammates and set roles", Users],
    ["/app/loan-product", "Loan programs", "Rates, terms, LTV/LTC and fees", Landmark],
    ["/app/fiscal-year", "Fiscal years", "Accounting periods and closing", Building2],
  ];
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div><h1>Company settings</h1><div className="sub">How your business appears on forms, and the setup behind your books.</div></div>
        <div className="row-flex">
          {all.length > 1 && <select className="input" value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Company">{all.map((c) => <option key={c.name}>{c.name}</option>)}</select>}
          <button className="btn" onClick={() => setAdding(true)}>Add company</button>
        </div>
      </div>
      <div className="grid dash">
        <section className="card card-pad">
          <div className="card-head"><h3 className="card-title">Company</h3><Link className="small" href={`/app/company/${encodeURIComponent(cur.name)}`}>All company fields</Link></div>
          <div className="review" style={{ marginBottom: 18 }}>
            <div className="rev-row"><span className="muted">Legal name</span><span>{cur.name}</span></div>
            <div className="rev-row"><span className="muted">Abbreviation</span><span>{cur.abbr}</span></div>
            <div className="rev-row"><span className="muted">Country</span><span>{cur.country}</span></div>
            <div className="rev-row"><span className="muted">Home currency</span><span>{cur.default_currency}</span></div>
          </div>
          <div className="grid c2" style={{ gap: 14 }}>
            <label className="field"><span className="field-label">Business email</span><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            <label className="field"><span className="field-label">Phone</span><input className="input" value={f.phone_no} onChange={(e) => setF({ ...f, phone_no: e.target.value })} /></label>
            <label className="field"><span className="field-label">Website</span><input className="input" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label>
            <label className="field"><span className="field-label">EIN / tax ID</span><input className="input" value={f.tax_id} onChange={(e) => setF({ ...f, tax_id: e.target.value })} /></label>
          </div>
          <div className="row-flex" style={{ justifyContent: "flex-end", marginTop: 16 }}><button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
        </section>
        <section className="card">
          <div className="card-pad card-head" style={{ marginBottom: 0 }}><h3 className="card-title">Setup</h3></div>
          {links.map(([href, t, d, I]) => (
            <Link key={href} href={href} className="setup-link"><I size={18} /><span><strong>{t}</strong><span className="small muted">{d}</span></span><ChevronRight size={16} /></Link>
          ))}
          <button className="setup-link" onClick={seedLending}><Landmark size={18} /><span><strong>Add starter loan programs</strong><span className="small muted">Fix & flip, DSCR, bridge, construction and document checklists</span></span><ChevronRight size={16} /></button>
        </section>
      </div>
    </div>
  );
}
