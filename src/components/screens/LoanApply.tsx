"use client";
// Apply for a loan — a guided Loan Application (Frappe Lending) wizard:
// program (Loan Product) → property & deal → amount & terms → borrower →
// documents (Loan Application Document rows, files in app_file) → review.
// Saves a real Loan Application and submits it for underwriting.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Upload, FileText, X, MapPin, Landmark } from "lucide-react";
import { api, useApi, money0, useToast, ErrorBox, Loading, Empty, today } from "@/components/ui";
import { LinkControl, CurrencyInput, optLabel } from "@/components/desk/controls";
import { fakeField } from "./TxnForm";
import { pmt } from "./Calculators";

type Row = Record<string, unknown>;
type Product = { name: string; product_name: string; rate_of_interest: number; maximum_loan_amount: number; amortization_type?: string; ltv_max_pct?: number; term_min_months?: number; term_max_months?: number; points_pct?: number; loan_purpose?: string; is_term_loan?: boolean };
type Doc = { file: string; document_type: string; file_name: string };
const STEPS = ["Loan program", "Property & deal", "Amount & terms", "Borrower", "Documents", "Review & submit"];
const enc = encodeURIComponent;

export default function LoanApply() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const products = useApi<{ rows: Product[] }>("/api/doc/Loan%20Product?limit=50&sort=product_name&dir=asc");
  const docTypes = useApi<{ rows: { name: string }[] }>("/api/doc/Loan%20Document%20Type?limit=50&sort=name&dir=asc");
  const me = useApi<{ companies?: { name: string }[] }>("/api/me");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [a, setA] = useState<Row>(() => ({
    applicant_type: "Customer",
    applicant: params.get("applicant") ?? "",
    posting_date: today(),
    loan_amount: params.get("loan_amount") ? Number(params.get("loan_amount")) : null,
    rate_of_interest: params.get("rate_of_interest") ? Number(params.get("rate_of_interest")) : null,
    repayment_periods: params.get("repayment_periods") ? Number(params.get("repayment_periods")) : null,
    repayment_method: "Repay Over Number of Periods",
    repayment_frequency: "Monthly",
    is_term_loan: 1,
    is_secured_loan: 1,
    property: params.get("property") ?? "",
  }));
  const [docs, setDocs] = useState<Doc[]>([]);
  const set = (k: string, v: unknown) => setA((s) => ({ ...s, [k]: v }));
  const product = products.data?.rows.find((p) => p.name === a.loan_product);

  // Program defaults.
  useEffect(() => {
    if (!product) return;
    setA((s) => ({
      ...s,
      rate_of_interest: s.rate_of_interest ?? product.rate_of_interest,
      repayment_periods: s.repayment_periods ?? product.term_max_months ?? 12,
    }));
  }, [product]);
  // Property → prefill deal details.
  useEffect(() => {
    if (!a.property) return;
    api<{ doc: Row }>(`/api/doc/Item/${enc(String(a.property))}`).then(({ doc }) => setA((s) => ({
      ...s,
      collateral_address: s.collateral_address || [doc.address, doc.city, doc.state, doc.zip].filter(Boolean).join(", "),
      property_type: s.property_type || doc.property_type,
      purchase_price_cents: s.purchase_price_cents ?? doc.list_price_cents ?? doc.estimated_value_cents ?? null,
      arv_cents: s.arv_cents ?? doc.arv_cents ?? null,
    }))).catch(() => {});
  }, [a.property]);
  // Applicant → contact details.
  useEffect(() => {
    if (!a.applicant || a.applicant_type !== "Customer") return;
    api<{ doc: Row }>(`/api/doc/Customer/${enc(String(a.applicant))}`).then(({ doc }) => setA((s) => ({
      ...s,
      applicant_name: doc.customer_name ?? s.applicant_name,
      applicant_email_address: s.applicant_email_address || doc.email_id || "",
      applicant_phone_number: s.applicant_phone_number || doc.mobile_no || "",
    }))).catch(() => {});
  }, [a.applicant, a.applicant_type]);

  const amount = Number(a.loan_amount ?? 0) / 100;
  const cost = (Number(a.purchase_price_cents ?? 0) + Number(a.rehab_budget_cents ?? 0)) / 100;
  const arv = Number(a.arv_cents ?? 0) / 100;
  const ltc = cost ? (amount / cost) * 100 : null;
  const ltv = arv ? (amount / arv) * 100 : null;
  const months = Number(a.repayment_periods ?? 0);
  const rate = Number(a.rate_of_interest ?? 0);
  const io = product?.amortization_type === "interest_only" || product?.amortization_type === "balloon";
  const payment = io ? (amount * rate) / 100 / 12 : pmt(amount, rate, months);

  const problems = useMemo(() => {
    const p: Record<number, string[]> = {};
    const add = (s: number, m: string) => (p[s] ??= []).push(m);
    if (!a.loan_product) add(0, "Choose a loan program");
    if (!a.collateral_address && !a.property) add(1, "Enter the property address");
    if (!a.loan_amount) add(2, "Enter the loan amount");
    if (product && a.loan_amount && product.maximum_loan_amount && Number(a.loan_amount) > Number(product.maximum_loan_amount)) add(2, `${product.product_name} lends up to ${money0(product.maximum_loan_amount)}`);
    if (product?.ltv_max_pct && ltv && ltv > product.ltv_max_pct + 0.001) add(2, `Loan-to-value ${ltv.toFixed(1)}% is above the ${product.ltv_max_pct}% maximum`);
    if (!months) add(2, "Enter the term");
    if (!a.applicant) add(3, "Choose or add the borrower");
    return p;
  }, [a, product, ltv, months]);
  const blocking = (s: number) => (problems[s] ?? []).filter((m) => !m.startsWith("Loan-to-value"));

  async function submit() {
    setErr(null);
    setBusy(true);
    try {
      const company = me.data?.companies?.[0]?.name;
      const body: Row = { ...a, company, status: "Open", documents: docs.map((d) => ({ file: d.file, document_type: d.document_type })) };
      for (const k of Object.keys(body)) if (body[k] === "" || body[k] === null) delete body[k];
      const { doc } = await api<{ doc: { name: string } }>("/api/doc/Loan%20Application", { method: "POST", json: body });
      try {
        await api(`/api/doc/Loan%20Application/${enc(doc.name)}/submit`, { method: "POST", json: {} });
        toast(`Application ${doc.name} submitted for review`);
      } catch (e) {
        toast(`Saved ${doc.name} as a draft: ${(e as Error).message}`, "error");
      }
      router.push(`/app/loan-application/${enc(doc.name)}`);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  const next = () => {
    if (blocking(step).length) { setErr(blocking(step)[0]); return; }
    setErr(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    document.getElementById("main")?.scrollTo({ top: 0 });
  };

  return (
    <div className="page wizard-page">
      <div className="page-head">
        <div>
          <h1>Apply for a loan</h1>
          <div className="sub">Takes about 5 minutes. You can save and finish later from Loan Applications.</div>
        </div>
        <Link className="btn" href="/app/loan-application">View applications</Link>
      </div>
      <div className="wizard">
        <ol className="wiz-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>
              <button onClick={() => i < step && setStep(i)} disabled={i > step} aria-current={i === step ? "step" : undefined}>
                <span className="dot">{i < step ? <Check size={13} /> : i + 1}</span>{s}
              </button>
            </li>
          ))}
        </ol>
        <section className="card card-pad wiz-body">
          {step === 0 && (
            <>
              <h2 className="wiz-h">What are you financing?</h2>
              {products.loading && <Loading rows={3} />}
              {products.data && products.data.rows.length === 0 && (
                <Empty icon={<Landmark size={28} />} title="No loan programs yet" text="Add the starter programs (fix & flip, DSCR rental, bridge, construction and more) or create your own."
                  action={<button className="btn primary" onClick={async () => { await api("/api/setup/lending", { method: "POST", json: {} }); products.reload(); docTypes.reload(); }}>Add starter programs</button>} />
              )}
              <div className="program-grid" role="radiogroup" aria-label="Loan program">
                {products.data?.rows.map((p) => (
                  <button key={p.name} role="radio" aria-checked={a.loan_product === p.name} className={`program ${a.loan_product === p.name ? "on" : ""}`}
                    onClick={() => setA((s) => ({ ...s, loan_product: p.name, rate_of_interest: p.rate_of_interest, repayment_periods: p.term_max_months ?? s.repayment_periods }))}>
                    <div className="program-top"><strong>{p.product_name}</strong>{a.loan_product === p.name && <Check size={16} />}</div>
                    <div className="program-rate">{Number(p.rate_of_interest).toFixed(2)}%<span> rate from</span></div>
                    <ul>
                      {p.maximum_loan_amount ? <li>Up to {money0(p.maximum_loan_amount)}</li> : null}
                      {p.ltv_max_pct ? <li>Up to {p.ltv_max_pct}% LTV</li> : null}
                      {p.term_min_months ? <li>{p.term_min_months === p.term_max_months ? `${p.term_max_months} months` : `${p.term_min_months}–${p.term_max_months} months`}</li> : null}
                      {p.amortization_type ? <li>{optLabel(p.amortization_type)}</li> : null}
                    </ul>
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="wiz-h">Tell us about the property</h2>
              <div className="grid c2" style={{ gap: 14 }}>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label>Property already in Submarket? (optional)</label>
                  <LinkControl f={fakeField("property", "Item")} doctype="Item" value={a.property} onChange={(v) => set("property", v)} linkFilters={{ item_type: "property" }} placeholder="Search your properties" />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="collat">Property address<span className="req">*</span></label>
                  <AddressInput id="collat" value={String(a.collateral_address ?? "")} onChange={(v, hit) => setA((s) => ({ ...s, collateral_address: v, ...(hit ? { address_line_1: [hit.housenumber, hit.street].filter(Boolean).join(" ") || s.address_line_1, city: hit.city ?? s.city, state: hit.state ?? s.state, zip_code: hit.postalcode ? Number(hit.postalcode) : s.zip_code } : {}) }))} />
                </div>
                <div className="field">
                  <label htmlFor="ptype">Property type</label>
                  <select id="ptype" className="select" value={String(a.property_type ?? "")} onChange={(e) => set("property_type", e.target.value)}>
                    <option value="">Select</option>
                    {["single_family", "townhouse", "condo", "duplex", "triplex", "quadplex", "multifamily_small", "multifamily_institutional", "mixed_use", "retail_strip", "office", "industrial_warehouse", "land"].map((t) => <option key={t} value={t}>{optLabel(t)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="purpose">Loan purpose</label>
                  <LinkControl id="purpose" f={fakeField("loan_purpose", "Loan Purpose")} doctype="Loan Purpose" value={a.loan_purpose} onChange={(v) => set("loan_purpose", v)} />
                </div>
                <div className="field"><label>Purchase price</label><CurrencyInput value={a.purchase_price_cents} onChange={(c) => set("purchase_price_cents", c)} /></div>
                <div className="field"><label>Rehab budget</label><CurrencyInput value={a.rehab_budget_cents} onChange={(c) => set("rehab_budget_cents", c)} /></div>
                <div className="field"><label>After repair value (ARV)</label><CurrencyInput value={a.arv_cents} onChange={(c) => set("arv_cents", c)} /></div>
                <div className="field"><label>Monthly rent (rentals)</label><CurrencyInput value={a.monthly_rent_cents} onChange={(c) => set("monthly_rent_cents", c)} /></div>
                <div className="field"><label htmlFor="close">Target closing date</label><input id="close" type="date" className="input" value={String(a.target_close_date ?? "")} onChange={(e) => set("target_close_date", e.target.value)} /></div>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="wiz-h">How much do you need?</h2>
              <div className="grid c2" style={{ gap: 14 }}>
                <div className="field"><label>Loan amount<span className="req">*</span></label><CurrencyInput value={a.loan_amount} onChange={(c) => set("loan_amount", c)} /></div>
                <div className="field"><label htmlFor="term">Term (months)<span className="req">*</span></label><input id="term" className="input num" type="number" value={String(a.repayment_periods ?? "")} onChange={(e) => set("repayment_periods", e.target.value ? Number(e.target.value) : null)} /></div>
                <div className="field"><label htmlFor="rate">Requested rate (%)</label><input id="rate" className="input num" type="number" step="0.125" value={String(a.rate_of_interest ?? "")} onChange={(e) => set("rate_of_interest", e.target.value ? Number(e.target.value) : null)} /><span className="desc">{product ? `${product.product_name} starts at ${product.rate_of_interest}%` : ""}</span></div>
                <div className="field">
                  <label htmlFor="freq">Payment frequency</label>
                  <select id="freq" className="select" value={String(a.repayment_frequency ?? "Monthly")} onChange={(e) => set("repayment_frequency", e.target.value)}>
                    {["Monthly", "Weekly", "Bi-Weekly", "Quarterly"].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </div>
              </div>
              <div className="wiz-metrics">
                <Metric label={io ? "Interest-only payment" : "Monthly payment"} value={amount ? money0(Math.round(payment * 100)) : "—"} />
                <Metric label="Loan to cost" value={ltc != null ? `${ltc.toFixed(1)}%` : "—"} />
                <Metric label="Loan to ARV" value={ltv != null ? `${ltv.toFixed(1)}%` : "—"} warn={!!(product?.ltv_max_pct && ltv && ltv > product.ltv_max_pct)} />
                <Metric label="Points at closing" value={product?.points_pct && amount ? money0(Math.round(amount * product.points_pct)) : "—"} />
              </div>
              {(problems[2] ?? []).filter((m) => m.startsWith("Loan-to-value")).map((m) => <div key={m} className="notice warn">{m}. You can still apply; an underwriter will review it.</div>)}
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="wiz-h">Who is borrowing?</h2>
              <div className="grid c2" style={{ gap: 14 }}>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label>Borrower<span className="req">*</span></label>
                  <LinkControl f={fakeField("applicant", "Customer")} doctype="Customer" value={a.applicant} onChange={(v) => set("applicant", v)} placeholder="Search borrowers or add a new one" />
                  <span className="desc">New borrowers are added as customers so their loans, payments and statements stay together.</span>
                </div>
                <div className="field"><label htmlFor="ent">Borrowing entity (LLC)</label><input id="ent" className="input" value={String(a.entity_name ?? "")} onChange={(e) => set("entity_name", e.target.value)} /></div>
                <div className="field">
                  <label htmlFor="fico">Credit score</label>
                  <select id="fico" className="select" value={String(a.credit_score_range ?? "")} onChange={(e) => set("credit_score_range", e.target.value)}>
                    <option value="">Select</option>{["760+", "720-759", "680-719", "640-679", "600-639", "Below 600"].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </div>
                <div className="field"><label htmlFor="exp">Deals completed in last 24 months</label><input id="exp" type="number" className="input num" value={String(a.deals_last_24_months ?? "")} onChange={(e) => set("deals_last_24_months", e.target.value ? Number(e.target.value) : null)} /></div>
                <div className="field"><label htmlFor="em">Email</label><input id="em" type="email" className="input" value={String(a.applicant_email_address ?? "")} onChange={(e) => set("applicant_email_address", e.target.value)} /></div>
                <div className="field"><label htmlFor="ph">Phone</label><input id="ph" type="tel" className="input" value={String(a.applicant_phone_number ?? "")} onChange={(e) => set("applicant_phone_number", e.target.value)} /></div>
                <div className="field"><label htmlFor="a1">Mailing address</label><input id="a1" className="input" value={String(a.address_line_1 ?? "")} onChange={(e) => set("address_line_1", e.target.value)} /></div>
                <div className="grid c3" style={{ gap: 8 }}>
                  <div className="field"><label htmlFor="ci">City</label><input id="ci" className="input" value={String(a.city ?? "")} onChange={(e) => set("city", e.target.value)} /></div>
                  <div className="field"><label htmlFor="st">State</label><input id="st" className="input" value={String(a.state ?? "")} onChange={(e) => set("state", e.target.value)} /></div>
                  <div className="field"><label htmlFor="zp">ZIP</label><input id="zp" className="input num" value={String(a.zip_code ?? "")} onChange={(e) => set("zip_code", e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null)} /></div>
                </div>
              </div>
            </>
          )}
          {step === 4 && (
            <>
              <h2 className="wiz-h">Upload documents</h2>
              <p className="muted small" style={{ marginTop: -6 }}>Optional now — you can add these later from the application. PDF, images or spreadsheets up to 10 MB.</p>
              <div className="doc-list">
                {(docTypes.data?.rows ?? []).map((t) => {
                  const mine = docs.filter((d) => d.document_type === t.name);
                  return (
                    <div key={t.name} className="doc-row">
                      <FileText size={18} className="muted" />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600 }}>{t.name}</div>
                        {mine.map((d) => (
                          <div key={d.file} className="small row-flex" style={{ gap: 6 }}>
                            <Check size={13} color="#108000" /> <a href={d.file} target="_blank" rel="noreferrer">{d.file_name}</a>
                            <button className="icon-btn" aria-label={`Remove ${d.file_name}`} onClick={() => setDocs((ds) => ds.filter((x) => x.file !== d.file))}><X size={13} /></button>
                          </div>
                        ))}
                      </div>
                      <UploadBtn onUploaded={(file, file_name) => setDocs((ds) => [...ds, { file, file_name, document_type: t.name }])} />
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {step === 5 && (
            <>
              <h2 className="wiz-h">Review your application</h2>
              <dl className="review">
                <Rev k="Program" v={product?.product_name} onEdit={() => setStep(0)} />
                <Rev k="Property" v={String(a.collateral_address ?? a.property ?? "")} onEdit={() => setStep(1)} />
                <Rev k="Property type" v={a.property_type ? optLabel(String(a.property_type)) : ""} onEdit={() => setStep(1)} />
                <Rev k="Purchase price / rehab / ARV" v={[a.purchase_price_cents, a.rehab_budget_cents, a.arv_cents].map((x) => (x ? money0(x) : "—")).join(" / ")} onEdit={() => setStep(1)} />
                <Rev k="Loan amount" v={a.loan_amount ? money0(a.loan_amount) : ""} onEdit={() => setStep(2)} />
                <Rev k="Term & rate" v={`${months} months at ${rate}%`} onEdit={() => setStep(2)} />
                <Rev k={io ? "Interest-only payment" : "Est. monthly payment"} v={amount ? money0(Math.round(payment * 100)) : ""} onEdit={() => setStep(2)} />
                <Rev k="Borrower" v={[a.applicant_name || a.applicant, a.entity_name].filter(Boolean).join(" · ")} onEdit={() => setStep(3)} />
                <Rev k="Contact" v={[a.applicant_email_address, a.applicant_phone_number].filter(Boolean).join(" · ")} onEdit={() => setStep(3)} />
                <Rev k="Documents" v={docs.length ? `${docs.length} uploaded` : "None yet"} onEdit={() => setStep(4)} />
              </dl>
              {Object.entries(problems).flatMap(([s, ms]) => ms.filter((m) => !m.startsWith("Loan-to-value")).map((m) => (
                <div key={m} className="notice warn"><button className="link" onClick={() => setStep(Number(s))}>{m}</button></div>
              )))}
              <p className="small muted">By submitting you confirm the information is accurate. Submitting creates Loan Application records that your lending team reviews, approves and converts into a Loan.</p>
            </>
          )}
          {err && <div style={{ marginTop: 12 }}><ErrorBox error={err} /></div>}
          <div className="wiz-foot">
            <button className="btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}><ChevronLeft size={15} /> Back</button>
            <div className="small muted">Step {step + 1} of {STEPS.length}</div>
            {step < STEPS.length - 1
              ? <button className="btn primary" onClick={next}>Next <ChevronRight size={15} /></button>
              : <button className="btn primary" disabled={busy || Object.keys(problems).some((s) => blocking(Number(s)).length)} onClick={submit}>{busy ? "Submitting…" : "Submit application"}</button>}
          </div>
        </section>
      </div>
    </div>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return <div className={`wiz-metric ${warn ? "warn" : ""}`}><div className="small muted">{label}</div><div className="v">{value}</div></div>;
}
function Rev({ k, v, onEdit }: { k: string; v: unknown; onEdit: () => void }) {
  return <div className="rev-row"><dt>{k}</dt><dd>{v ? String(v) : <span className="muted">—</span>}</dd><button className="link small" onClick={onEdit}>Edit</button></div>;
}

function UploadBtn({ onUploaded }: { onUploaded: (url: string, name: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <>
      <input ref={ref} type="file" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setBusy(true);
        try {
          const fd = new FormData();
          fd.append("file", f);
          fd.append("doctype", "Loan Application");
          const ws = localStorage.getItem("ws") ?? "submarket";
          const r = await fetch("/api/files", { method: "POST", body: fd, headers: { "x-workspace": ws } });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? "Upload failed");
          onUploaded(j.url, j.file_name);
        } catch (er) { toast((er as Error).message, "error"); }
        finally { setBusy(false); if (ref.current) ref.current.value = ""; }
      }} />
      <button className="btn sm" disabled={busy} onClick={() => ref.current?.click()}><Upload size={14} /> {busy ? "Uploading…" : "Upload"}</button>
    </>
  );
}

type Hit = { label: string; housenumber?: string; street?: string; city?: string; state?: string; postalcode?: string };
export function AddressInput({ id, value, onChange }: { id?: string; value: string; onChange: (v: string, hit?: Hit) => void }) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lookup = (text: string) => {
    if (t.current) clearTimeout(t.current);
    if (text.trim().length < 4) { setHits([]); return; }
    t.current = setTimeout(async () => {
      try { const r = await api<{ results: Hit[] }>(`/api/geo/geocode?text=${enc(text)}`); setHits(r.results); setOpen(true); }
      catch { setHits([]); } // geocoder not configured: plain text input still works
    }, 250);
  };
  return (
    <div style={{ position: "relative" }}>
      <MapPin size={15} style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }} />
      <input id={id} className="input" style={{ paddingLeft: 30, width: "100%" }} value={value} autoComplete="off" placeholder="Street, city, state ZIP"
        onChange={(e) => { onChange(e.target.value); lookup(e.target.value); }} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && hits.length > 0 && (
        <ul className="map-geo-list" role="listbox" style={{ top: 40 }}>
          {hits.map((h, i) => <li key={i} role="option" aria-selected={false} onMouseDown={() => { onChange(h.label, h); setOpen(false); }}><MapPin size={14} /> {h.label}</li>)}
        </ul>
      )}
    </div>
  );
}
