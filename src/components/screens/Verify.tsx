"use client";
// Verification — the in-portal KYC file. Onboarding stays exactly as it is;
// this deepens it after sign-up, for sellers and investors alike:
//   1. Identity (CIP: name, date of birth, address, tax ID, government ID)
//   2. Background & AML (occupation, source of funds, PEP, OFAC, W-9)
//   3. Investor status (Reg D Rule 501(a) accredited tests, 506(c)
//      verification route, Reg CF 12-month investment limit, suitability)
//   4. Seller authority (title, authority to sell, liens, FIRPTA)
//   5. Entity (only when acting for an LLC, trust, corporation…):
//      formation, EIN, beneficial owners ≥ 25% and a control person
//   6. Review & submit
// Each section saves on its own (PUT /api/kyc) and is submitted for review.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, ShieldCheck, Upload, FileText, Lock, Info, Plus, Trash2 } from "lucide-react";
import { api, useApi, money0, useToast, ErrorBox, Loading, Pill } from "@/components/ui";
import { CurrencyInput } from "@/components/desk/controls";

type Data = Record<string, unknown>;
type Sec = { data: Data; status: string; review_note?: string; submitted_at?: string };
type K = {
  sections: Record<string, Sec>;
  derived: { accredited: boolean; basis: string[]; misses: string[]; regCf: { limit: number | null; remaining: number | null; rule: string; unlimited: boolean } };
  persona: string;
  onboarding: { roles?: string[]; primary?: string };
};

const STEPS = [
  { id: "identity", label: "Identity" },
  { id: "aml", label: "Background & funds" },
  { id: "investor", label: "Investor status" },
  { id: "seller", label: "Seller authority" },
  { id: "entity", label: "Entity (optional)" },
  { id: "review", label: "Review & submit" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR".split(" ");

export default function Verify() {
  const params = useSearchParams();
  const toast = useToast();
  const k = useApi<K>("/api/kyc");
  const [step, setStep] = useState<StepId>((params.get("step") as StepId) || "identity");
  const [draft, setDraft] = useState<Record<string, Data>>({});
  const [errs, setErrs] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!k.data) return;
    const d: Record<string, Data> = {};
    for (const s of STEPS) d[s.id] = { ...(k.data.sections[s.id]?.data ?? {}) };
    setDraft(d);
  }, [k.data]);

  const sec = (id: string) => draft[id] ?? {};
  const set = (id: string, key: string, v: unknown) => setDraft((s) => ({ ...s, [id]: { ...(s[id] ?? {}), [key]: v } }));
  const status = (id: string) => k.data?.sections[id]?.status ?? "not started";

  const save = async (id: string, submit: boolean) => {
    setBusy(true);
    setErr(null);
    setErrs([]);
    try {
      await api("/api/kyc", { method: "PUT", json: { section: id, data: draft[id] ?? {}, submit } });
      toast(submit ? "Submitted for review" : "Saved");
      k.reload();
      if (submit) {
        const i = STEPS.findIndex((s) => s.id === id);
        setStep(STEPS[Math.min(i + 1, STEPS.length - 1)].id);
      }
    } catch (e) {
      const ex = e as Error & { body?: { fields?: string[] } };
      setErr(ex.message);
      if (ex.body?.fields) setErrs(ex.body.fields);
    } finally {
      setBusy(false);
    }
  };

  if (!k.data) return <div className="page"><Loading rows={8} /></div>;
  const done = STEPS.filter((s) => s.id !== "review" && ["submitted", "verified"].includes(status(s.id))).length;

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <div className="page-head">
        <div>
          <h1 className="row-flex" style={{ gap: 10 }}><ShieldCheck size={24} /> Verification</h1>
          <p className="muted mt0" style={{ maxWidth: 720 }}>
            We verify everyone who sells, buys or invests on Submarket. It keeps offers real, protects your money, and is required before you can invest in a Regulation D or Regulation Crowdfunding offering. Most people finish in about ten minutes.
          </p>
        </div>
        <div className="right">
          <div className="small muted">{done} of 5 sections submitted</div>
          <div className="bar" style={{ width: 180, height: 6, background: "var(--line-soft)", borderRadius: 3, marginTop: 6 }}>
            <div style={{ width: `${(done / 5) * 100}%`, height: "100%", background: "var(--green)", borderRadius: 3 }} />
          </div>
        </div>
      </div>
      <div className="wizard">
        <ol className="wiz-steps card" style={{ padding: "6px 0" }}>
          {STEPS.map((s, i) => {
            const st = status(s.id);
            const ok = st === "submitted" || st === "verified";
            return (
              <li key={s.id} className={`${step === s.id ? "on" : ""} ${ok ? "done" : ""}`}>
                <button onClick={() => { setStep(s.id); setErrs([]); setErr(null); }}>
                  <span className="dot">{ok ? <Check size={13} /> : i + 1}</span>
                  <span style={{ flex: 1 }}>{s.label}</span>
                  {s.id !== "review" && <span className="small muted" style={{ textTransform: "capitalize" }}>{st === "not started" ? "" : st.replace("_", " ")}</span>}
                </button>
              </li>
            );
          })}
          <li className="small muted" style={{ padding: "12px 14px", display: "flex", gap: 8 }}>
            <Lock size={14} style={{ flex: "none", marginTop: 2 }} /> Full Social Security and ID numbers are never stored — we keep the last four digits and a one-way fingerprint.
          </li>
        </ol>
        <section className="card card-pad wiz-body">
          <ErrorBox error={err} />
          {step === "identity" && <Identity d={sec("identity")} set={(a, b) => set("identity", a, b)} errs={errs} />}
          {step === "aml" && <Aml d={sec("aml")} set={(a, b) => set("aml", a, b)} errs={errs} />}
          {step === "investor" && <Investor d={sec("investor")} set={(a, b) => set("investor", a, b)} errs={errs} derived={k.data.derived} />}
          {step === "seller" && <Seller d={sec("seller")} set={(a, b) => set("seller", a, b)} errs={errs} />}
          {step === "entity" && <Entity d={sec("entity")} set={(a, b) => set("entity", a, b)} errs={errs} />}
          {step === "review" && <Review k={k.data} go={setStep} />}
          {step !== "review" && (
            <div className="wiz-foot">
              <span className="small muted">
                {k.data.sections[step]?.review_note ? <>Reviewer note: {k.data.sections[step]!.review_note}</> : status(step) === "verified" ? "Verified — contact support to change it." : "Your answers save as a draft until you submit."}
              </span>
              <div className="row-flex">
                <button className="btn" disabled={busy || status(step) === "verified"} onClick={() => save(step, false)}>Save draft</button>
                <button className="btn primary" disabled={busy || status(step) === "verified"} onClick={() => save(step, true)}>Submit section</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ── controls ─────────────────────────────────────────────────────────────
type P = { d: Data; set: (k: string, v: unknown) => void; errs: string[] };
const errFor = (errs: string[], k: string) => {
  const e = errs.find((x) => x === k || x.startsWith(`${k}:`));
  return e ? (e.includes(":") ? e.split(":").slice(1).join(":") : "Required") : null;
};
function F({ label, k, errs, req, desc, children, span }: { label: string; k: string; errs: string[]; req?: boolean; desc?: string; children: React.ReactNode; span?: number }) {
  const e = errFor(errs, k);
  return (
    <div className="field" style={span ? { gridColumn: `span ${span}` } : undefined}>
      <label htmlFor={`k-${k}`}>{label}{req && <span className="req">*</span>}</label>
      {children}
      {desc && <span className="desc">{desc}</span>}
      {e && <span className="err">{e}</span>}
    </div>
  );
}
function T({ d, set, k, type = "text", ph, auto, errs }: { d: Data; set: P["set"]; k: string; type?: string; ph?: string; auto?: string; errs: string[] }) {
  return <input id={`k-${k}`} className="input" type={type} placeholder={ph} autoComplete={auto} aria-invalid={Boolean(errFor(errs, k))} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />;
}
function S({ d, set, k, opts, errs }: { d: Data; set: P["set"]; k: string; opts: string[]; errs: string[] }) {
  return (
    <select id={`k-${k}`} className="input" aria-invalid={Boolean(errFor(errs, k))} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)}>
      <option value="">Select…</option>
      {opts.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
function YN({ d, set, k }: { d: Data; set: P["set"]; k: string }) {
  return (
    <div className="seg sm" role="radiogroup">
      {["No", "Yes"].map((o) => (
        <button key={o} type="button" role="radio" aria-checked={d[k] === (o === "Yes")} className={d[k] === (o === "Yes") ? "on" : ""} onClick={() => set(k, o === "Yes")}>{o}</button>
      ))}
    </div>
  );
}
function Multi({ d, set, k, opts }: { d: Data; set: P["set"]; k: string; opts: string[] }) {
  const cur = (Array.isArray(d[k]) ? d[k] : []) as string[];
  return (
    <div className="row-flex" style={{ flexWrap: "wrap", gap: 6 }}>
      {opts.map((o) => {
        const on = cur.includes(o);
        return <button key={o} type="button" aria-pressed={on} className={`btn pill sm ${on ? "primary" : ""}`} onClick={() => set(k, on ? cur.filter((x) => x !== o) : [...cur, o])}>{o}</button>;
      })}
    </div>
  );
}
function Money({ d, set, k }: { d: Data; set: P["set"]; k: string }) {
  return <CurrencyInput id={`k-${k}`} value={d[k] ?? null} onChange={(c) => set(k, c)} placeholder="$0" />;
}
function Check2({ d, set, k, children }: { d: Data; set: P["set"]; k: string; children: React.ReactNode }) {
  return (
    <label className="check-row" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", fontSize: 14 }}>
      <input type="checkbox" checked={d[k] === true} onChange={(e) => set(k, e.target.checked)} style={{ marginTop: 3 }} />
      <span>{children}</span>
    </label>
  );
}
function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: number }) {
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: "14px 16px", marginBottom: 18 }}>{children}</div>;
}
function H({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div style={{ margin: "6px 0 12px" }}>
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{children}</h3>
      {sub && <p className="small muted" style={{ margin: "2px 0 0" }}>{sub}</p>}
    </div>
  );
}
function UploadSlot({ section, kind, label }: { section: string; kind: string; label: string }) {
  const files = useApi<{ files: { id: string; file_name: string; url: string }[] }>(`/api/files?doctype=KYC&docname=${section}:${kind}`);
  const [busy, setBusy] = useState(false);
  const up = async (f: File) => {
    setBusy(true);
    const fd = new FormData();
    fd.append("file", f);
    fd.append("doctype", "KYC");
    fd.append("docname", `${section}:${kind}`);
    try {
      await fetch("/api/files", { method: "POST", body: fd, headers: { "x-workspace": localStorage.getItem("ws") ?? "" } });
      files.reload();
    } finally {
      setBusy(false);
    }
  };
  const list = files.data?.files ?? [];
  return (
    <label className="dropzone" style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, border: "1.5px dashed var(--line)", borderRadius: 8, cursor: "pointer" }}>
      {list.length ? <FileText size={18} color="var(--green)" /> : <Upload size={18} />}
      <span style={{ flex: 1 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="small muted" style={{ display: "block" }}>{list.length ? list.map((f) => f.file_name).join(", ") : busy ? "Uploading…" : "PDF, JPG or PNG up to 10 MB"}</span>
      </span>
      <input type="file" accept="image/*,application/pdf" hidden onChange={(e) => e.target.files?.[0] && up(e.target.files[0])} />
    </label>
  );
}

// ── 1. Identity ──────────────────────────────────────────────────────────
function Identity({ d, set, errs }: P) {
  const p = { d, set, errs };
  return (
    <>
      <h2 className="wiz-h">Identity</h2>
      <p className="small muted mt0">Federal Customer Identification Program rules require your legal name, date of birth, residential address and a taxpayer identification number. Use the name exactly as it appears on your ID.</p>
      <H>Legal name</H>
      <Grid cols={4}>
        <F label="First name" k="legal_first" errs={errs} req><T {...p} k="legal_first" auto="given-name" /></F>
        <F label="Middle name" k="legal_middle" errs={errs}><T {...p} k="legal_middle" auto="additional-name" /></F>
        <F label="Last name" k="legal_last" errs={errs} req><T {...p} k="legal_last" auto="family-name" /></F>
        <F label="Suffix" k="suffix" errs={errs}><S {...p} k="suffix" opts={["Jr.", "Sr.", "II", "III", "IV"]} /></F>
        <F label="Other names used" k="aka" errs={errs} span={2} desc="Maiden or former names, if any."><T {...p} k="aka" /></F>
        <F label="Date of birth" k="dob" errs={errs} req><T {...p} k="dob" type="date" auto="bday" /></F>
        <F label="Mobile phone" k="phone" errs={errs}><T {...p} k="phone" type="tel" auto="tel" /></F>
      </Grid>
      <H>Citizenship & tax</H>
      <Grid cols={3}>
        <F label="Citizenship" k="citizenship" errs={errs} req><S {...p} k="citizenship" opts={["U.S. citizen", "U.S. permanent resident", "Non-resident alien"]} /></F>
        <F label="Taxpayer ID type" k="tax_id_type" errs={errs} req><S {...p} k="tax_id_type" opts={["SSN", "ITIN", "Foreign tax ID"]} /></F>
        <F label={d.tax_id_last4 ? `Taxpayer ID (on file •••• ${d.tax_id_last4})` : "Taxpayer ID"} k="tax_id_last4" errs={errs} req desc="Stored as the last four digits only.">
          <input id="k-tax_id_last4" className="input" inputMode="numeric" autoComplete="off" placeholder={d.tax_id_last4 ? "Enter to replace" : "123-45-6789"} value={String(d.tax_id ?? "")} onChange={(e) => set("tax_id", e.target.value)} />
        </F>
        {d.citizenship === "Non-resident alien" && <F label="Country of tax residence" k="tax_country" errs={errs}><T {...p} k="tax_country" /></F>}
      </Grid>
      <H sub="Your home address — not a P.O. box.">Residential address</H>
      <Grid cols={6}>
        <F label="Street" k="street" errs={errs} req span={4}><T {...p} k="street" auto="address-line1" /></F>
        <F label="Unit" k="unit" errs={errs} span={2}><T {...p} k="unit" auto="address-line2" /></F>
        <F label="City" k="city" errs={errs} req span={3}><T {...p} k="city" auto="address-level2" /></F>
        <F label="State" k="state" errs={errs} req><S {...p} k="state" opts={STATES} /></F>
        <F label="ZIP" k="zip" errs={errs} req span={2}><T {...p} k="zip" auto="postal-code" /></F>
        <F label="Years at this address" k="years_at_address" errs={errs} span={2}><S {...p} k="years_at_address" opts={["Less than 1", "1–2", "3–5", "More than 5"]} /></F>
      </Grid>
      <H sub="A photo of the front and back, and a selfie so we can match it to you.">Government ID</H>
      <Grid cols={4}>
        <F label="ID type" k="id_type" errs={errs} req><S {...p} k="id_type" opts={["Driver's license", "State ID", "U.S. passport", "Foreign passport", "Permanent resident card"]} /></F>
        <F label={d.id_number_last4 ? `ID number (•••• ${d.id_number_last4})` : "ID number"} k="id_number_last4" errs={errs} req>
          <input className="input" autoComplete="off" value={String(d.id_number ?? "")} placeholder={d.id_number_last4 ? "Enter to replace" : ""} onChange={(e) => set("id_number", e.target.value)} />
        </F>
        <F label="Issuing state / country" k="id_issuer" errs={errs}><T {...p} k="id_issuer" /></F>
        <F label="Expiration date" k="id_expiry" errs={errs}><T {...p} k="id_expiry" type="date" /></F>
      </Grid>
      <Grid cols={3}>
        <UploadSlot section="identity" kind="id-front" label="ID — front" />
        <UploadSlot section="identity" kind="id-back" label="ID — back" />
        <UploadSlot section="identity" kind="selfie" label="Selfie" />
      </Grid>
    </>
  );
}

// ── 2. Background & AML ─────────────────────────────────────────────────
function Aml({ d, set, errs }: P) {
  const p = { d, set, errs };
  return (
    <>
      <h2 className="wiz-h">Background & source of funds</h2>
      <p className="small muted mt0">Anti-money-laundering rules ask where the money for a purchase or investment comes from, and whether you hold a public position.</p>
      <H>Employment</H>
      <Grid cols={3}>
        <F label="Employment status" k="employment_status" errs={errs}><S {...p} k="employment_status" opts={["Employed", "Self-employed", "Business owner", "Retired", "Student", "Not employed"]} /></F>
        <F label="Occupation" k="occupation" errs={errs} req><T {...p} k="occupation" auto="organization-title" /></F>
        <F label="Employer / business" k="employer" errs={errs}><T {...p} k="employer" auto="organization" /></F>
      </Grid>
      <H>Money</H>
      <Grid cols={1}>
        <F label="Source of funds for this account" k="source_of_funds" errs={errs} req><Multi {...p} k="source_of_funds" opts={["Employment income", "Business income", "Savings", "Sale of property", "Investment returns", "Inheritance", "Gift", "Loan proceeds", "Retirement funds", "Other"]} /></F>
        <F label="How did you build your overall wealth?" k="source_of_wealth" errs={errs} desc="One or two sentences."><textarea className="textarea input" rows={2} value={String(d.source_of_wealth ?? "")} onChange={(e) => set("source_of_wealth", e.target.value)} /></F>
      </Grid>
      <Grid cols={3}>
        <F label="Expected activity in the next 12 months" k="expected_volume" errs={errs}><S {...p} k="expected_volume" opts={["Under $50,000", "$50,000–$250,000", "$250,000–$1M", "$1M–$5M", "Over $5M"]} /></F>
        <F label="Funds coming from outside the U.S.?" k="foreign_funds" errs={errs}><YN {...p} k="foreign_funds" /></F>
        <F label="Using a third party's money?" k="third_party_funds" errs={errs}><YN {...p} k="third_party_funds" /></F>
      </Grid>
      <H sub="A politically exposed person is a current or former senior official of a government, military, political party or state-owned company — or their close family or associate.">Public exposure</H>
      <Grid cols={2}>
        <F label="Are you a politically exposed person?" k="pep" errs={errs} req><YN {...p} k="pep" /></F>
        <F label="Is a close family member or associate one?" k="pep_family" errs={errs}><YN {...p} k="pep_family" /></F>
        {(d.pep === true || d.pep_family === true) && <F label="Position, country and dates" k="pep_detail" errs={errs} span={2}><T {...p} k="pep_detail" /></F>}
      </Grid>
      <H>Securities-industry affiliations</H>
      <Grid cols={2}>
        <F label="Are you associated with a FINRA member broker-dealer?" k="finra_affiliated" errs={errs} desc="FINRA Rule 3210 — we may need your employer's consent."><YN {...p} k="finra_affiliated" /></F>
        <F label="Are you a director, officer or 10% owner of a public company?" k="control_person" errs={errs}><YN {...p} k="control_person" /></F>
        {d.control_person === true && <F label="Company name and ticker" k="control_company" errs={errs} span={2}><T {...p} k="control_company" /></F>}
      </Grid>
      <H>Certifications</H>
      <Check2 {...p} k="sanctions_attest">I am not on, owned by or acting for anyone on the U.S. Treasury OFAC Specially Designated Nationals list or any other U.S. sanctions list, and I am not in a comprehensively sanctioned country or region.{errFor(errs, "sanctions_attest") && <span className="err small" style={{ display: "block", color: "var(--red)" }}>{errFor(errs, "sanctions_attest")}</span>}</Check2>
      {d.citizenship !== "Non-resident alien" && (
        <Check2 {...p} k="w9_cert">Under penalties of perjury (IRS Form W-9), the taxpayer ID I gave is correct, I am a U.S. person, and I am not subject to backup withholding — unless I check the box below.</Check2>
      )}
      <Check2 {...p} k="backup_withholding">The IRS has notified me that I am subject to backup withholding.</Check2>
    </>
  );
}

// ── 3. Investor status ───────────────────────────────────────────────────
function Investor({ d, set, errs, derived }: P & { derived: K["derived"] }) {
  const p = { d, set, errs };
  const joint = d.filing === "joint";
  // Live calculation on the draft (the server stores the same result).
  const live = useMemo(() => liveInvestor(d), [d]);
  const ack = (d.acknowledgements ?? {}) as Record<string, boolean>;
  const setAck = (k: string, v: boolean) => set("acknowledgements", { ...ack, [k]: v });
  const nwCalc = Number(d.total_assets ?? 0) - Number(d.total_liabilities ?? 0);
  return (
    <>
      <h2 className="wiz-h">Investor status</h2>
      <p className="small muted mt0">These answers decide which offerings you can join: Regulation D Rule 506(b) and 506(c) offerings are for accredited investors (506(b) may admit up to 35 non-accredited, sophisticated purchasers); Regulation Crowdfunding is open to everyone, with a 12-month limit for non-accredited investors.</p>
      <H>Household</H>
      <Grid cols={3}>
        <F label="Answer for" k="filing" errs={errs} req>
          <div className="seg sm">
            {[["individual", "Myself"], ["joint", "Me + spouse / partner"]].map(([v, l]) => <button type="button" key={v} className={d.filing === v ? "on" : ""} onClick={() => set("filing", v)}>{l}</button>)}
          </div>
        </F>
      </Grid>
      <H sub={joint ? "Joint income with your spouse or spousal equivalent." : "Your individual income (wages, business, interest, dividends, rents)."}>Income</H>
      <Grid cols={3}>
        <F label={`${new Date().getFullYear() - 1} income`} k="income_y1" errs={errs} req><Money {...p} k="income_y1" /></F>
        <F label={`${new Date().getFullYear() - 2} income`} k="income_y2" errs={errs}><Money {...p} k="income_y2" /></F>
        <F label={`Expected ${new Date().getFullYear()} income`} k="income_expected" errs={errs}><Money {...p} k="income_expected" /></F>
      </Grid>
      <H sub="Do not count your primary home as an asset. Count mortgage debt on it only above its value, or any increase in the last 60 days that was not used to buy it (Rule 501(a)(5)).">Net worth</H>
      <Grid cols={3}>
        <F label="Total assets (excluding primary home)" k="total_assets" errs={errs}><Money {...p} k="total_assets" /></F>
        <F label="Total liabilities" k="total_liabilities" errs={errs}><Money {...p} k="total_liabilities" /></F>
        <F label="Net worth" k="net_worth" errs={errs} req desc={d.total_assets ? `From your entries: ${money0(nwCalc)}` : undefined}>
          <div className="row-flex" style={{ gap: 6 }}>
            <Money {...p} k="net_worth" />
            {Boolean(d.total_assets) && <button type="button" className="btn sm" onClick={() => set("net_worth", nwCalc)}>Use</button>}
          </div>
        </F>
        <F label="Liquid net worth" k="liquid_net_worth" errs={errs} desc="Cash and assets you could sell within 30 days."><Money {...p} k="liquid_net_worth" /></F>
        <F label="Reg CF investments in the last 12 months" k="cf_invested_12m" errs={errs} desc="Across every crowdfunding portal."><Money {...p} k="cf_invested_12m" /></F>
      </Grid>
      <H sub="Any one of these also makes you accredited.">Professional status</H>
      <Grid cols={2}>
        <F label="Securities licenses in good standing" k="licenses" errs={errs} span={2}><Multi {...p} k="licenses" opts={["Series 7", "Series 65", "Series 82"]} /></F>
        {(d.licenses as string[] | undefined)?.length ? <F label="FINRA CRD number" k="license_crd" errs={errs}><T {...p} k="license_crd" /></F> : null}
        <F label="Director, executive officer or general partner of the issuer?" k="insider_of_issuer" errs={errs}><YN {...p} k="insider_of_issuer" /></F>
        <F label="Knowledgeable employee of a private fund?" k="knowledgeable_employee" errs={errs}><YN {...p} k="knowledgeable_employee" /></F>
        <F label="Family client of a family office with $5M+ in assets?" k="family_client" errs={errs}><YN {...p} k="family_client" /></F>
      </Grid>

      <div className="card card-pad" style={{ background: "var(--surface-2)", marginBottom: 18 }}>
        <div className="row-flex" style={{ alignItems: "flex-start", gap: 24, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}>
            <div className="small muted">Accredited investor (Rule 501(a))</div>
            <div style={{ fontSize: 20, fontWeight: 700, margin: "4px 0" }}>{live.accredited ? "Qualifies" : "Does not qualify yet"}</div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {(live.accredited ? live.basis : live.misses).map((b) => <li key={b}>{b}</li>)}
            </ul>
          </div>
          <div style={{ flex: "1 1 260px" }}>
            <div className="small muted">Reg CF limit — next 12 months</div>
            <div style={{ fontSize: 20, fontWeight: 700, margin: "4px 0" }}>{live.cf.unlimited ? "No limit" : `${money0(live.cf.remaining)} remaining`}</div>
            <div className="small">{live.cf.unlimited ? live.cf.rule : `Limit ${money0(live.cf.limit)}. ${live.cf.rule}`}</div>
          </div>
        </div>
        {derived.accredited !== live.accredited && <div className="small muted" style={{ marginTop: 8 }}>Submit this section to update your verified status.</div>}
      </div>

      {live.accredited && (
        <>
          <H sub="Rule 506(c) offerings must verify your status. Choose how — we'll ask for the matching document.">Verification for 506(c) offerings</H>
          <Grid cols={1}>
            <F label="Verification method" k="verification_method" errs={errs}>
              <S {...p} k="verification_method" opts={["Self-certify (506(b) offerings only)", "IRS forms for the last two years (W-2, 1099, K-1, 1040)", "Bank and brokerage statements (last 3 months) and a credit report", "Letter from a CPA, attorney, RIA or broker-dealer (within 90 days)", "FINRA license check (Series 7, 65 or 82)"]} />
            </F>
            {!!d.verification_method && !String(d.verification_method).startsWith("Self") && !String(d.verification_method).startsWith("FINRA") && <UploadSlot section="investor" kind="accreditation" label="Verification documents" />}
          </Grid>
        </>
      )}

      <H sub="Helps match you with offerings that fit.">Experience & goals</H>
      <Grid cols={3}>
        <F label="Real estate investing experience" k="experience" errs={errs}><S {...p} k="experience" opts={["None", "1–2 deals", "3–10 deals", "More than 10 deals", "Professional"]} /></F>
        <F label="Risk tolerance" k="risk_tolerance" errs={errs}><S {...p} k="risk_tolerance" opts={["Conservative", "Moderate", "Growth", "Aggressive"]} /></F>
        <F label="Time horizon" k="horizon" errs={errs}><S {...p} k="horizon" opts={["Under 1 year", "1–3 years", "3–5 years", "5–10 years", "10+ years"]} /></F>
        <F label="Objectives" k="objectives" errs={errs} span={3}><Multi {...p} k="objectives" opts={["Monthly income", "Long-term growth", "Tax advantages", "Diversification", "Preserve capital"]} /></F>
      </Grid>
      <H>Acknowledgements</H>
      {[
        ["illiquid", "Private real estate investments are illiquid. I may not be able to sell or get my money back for years."],
        ["loss", "I can afford to lose my entire investment."],
        ["limits", "My Reg CF limit applies across all crowdfunding offerings in a rolling 12 months, and the figures above are accurate."],
        ["resale", "Securities bought under Regulation Crowdfunding generally cannot be resold for one year (17 CFR 227.501), and Regulation D securities are restricted securities."],
        ["cancel", "I can cancel a Reg CF commitment until 48 hours before the offering deadline (17 CFR 227.304)."],
      ].map(([k2, t]) => (
        <label key={k2} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "6px 0", fontSize: 14 }}>
          <input type="checkbox" checked={ack[k2] === true} onChange={(e) => setAck(k2, e.target.checked)} style={{ marginTop: 3 }} />
          <span>{t}{errFor(errs, `ack_${k2}`) && <span style={{ color: "var(--red)" }}> — required</span>}</span>
        </label>
      ))}
    </>
  );
}

// Client mirror of lib/kyc.ts so the result updates as the person types.
function liveInvestor(d: Data) {
  const n = (k: string) => Number(d[k] ?? 0) || 0;
  const joint = d.filing === "joint";
  const bar = joint ? 300_000_00 : 200_000_00;
  const basis: string[] = [];
  const misses: string[] = [];
  if (n("net_worth") > 1_000_000_00) basis.push("Net worth over $1,000,000 excluding primary residence");
  else misses.push("Net worth (excluding primary residence) is not over $1,000,000");
  if (n("income_y1") > bar && n("income_y2") > bar && n("income_expected") > bar) basis.push(`${joint ? "Joint income over $300,000" : "Income over $200,000"} in each of the last two years, same expected this year`);
  else misses.push(`${joint ? "Joint income" : "Income"} not over ${joint ? "$300,000" : "$200,000"} in both prior years and expected this year`);
  const lic = ((d.licenses as string[]) ?? []).filter((l) => ["Series 7", "Series 65", "Series 82"].includes(l));
  if (lic.length) basis.push(`${lic.join(", ")} in good standing`);
  if (d.insider_of_issuer) basis.push("Director, executive officer or general partner of the issuer");
  if (d.knowledgeable_employee) basis.push("Knowledgeable employee of a private fund");
  if (d.family_client) basis.push("Family client of a qualifying family office");
  const accredited = basis.length > 0;
  let cf: { limit: number; remaining: number; rule: string; unlimited: boolean };
  if (accredited) cf = { limit: 0, remaining: 0, rule: "Accredited investors have no Regulation Crowdfunding limit.", unlimited: true };
  else {
    const inc = n("income_y1"), nw = n("net_worth"), g = Math.max(inc, nw);
    const small = inc < 124_000_00 || nw < 124_000_00;
    const limit = Math.min(124_000_00, small ? Math.max(2_500_00, Math.round(g * 0.05)) : Math.round(g * 0.1));
    cf = { limit, remaining: Math.max(0, limit - n("cf_invested_12m")), unlimited: false, rule: small ? "Income or net worth under $124,000: the greater of $2,500 or 5% of the greater of the two." : "Both $124,000 or more: 10% of the greater, capped at $124,000." };
  }
  return { accredited, basis, misses, cf };
}

// ── 4. Seller authority ─────────────────────────────────────────────────
function Seller({ d, set, errs }: P) {
  const p = { d, set, errs };
  return (
    <>
      <h2 className="wiz-h">Seller authority</h2>
      <p className="small muted mt0">Before an offer is accepted we confirm who holds title and who can sign. Skip this section if you are only buying or investing.</p>
      <H>Title</H>
      <Grid cols={2}>
        <F label="How is title held?" k="title_holder" errs={errs} req><S {...p} k="title_holder" opts={["Me alone", "Me and my spouse", "Me and other co-owners", "A trust", "An LLC or corporation", "An estate", "A bank / servicer (REO)"]} /></F>
        <F label="Your authority to sell" k="authority" errs={errs} req><S {...p} k="authority" opts={["I am the owner on title", "Co-owner — all owners agree", "Trustee", "Executor / administrator with letters testamentary", "Power of attorney", "Officer or manager of the owning entity", "Court-appointed (guardian, receiver)"]} /></F>
        {!!d.title_holder && d.title_holder !== "Me alone" && (
          <F label="Names of every other owner on title" k="other_owners" errs={errs} span={2}><T {...p} k="other_owners" /></F>
        )}
        <F label="Year you acquired the property" k="acquired_year" errs={errs}><T {...p} k="acquired_year" type="number" /></F>
        <F label="How did you acquire it?" k="acquired_how" errs={errs}><S {...p} k="acquired_how" opts={["Purchase", "Inheritance", "Gift", "Divorce settlement", "Foreclosure / auction", "Built it"]} /></F>
      </Grid>
      {d.authority && d.authority !== "I am the owner on title" && <Grid cols={1}><UploadSlot section="seller" kind="authority" label="Proof of authority (trust certificate, letters testamentary, POA, operating agreement)" /></Grid>}
      <H>Liens & status</H>
      <Grid cols={3}>
        <F label="Open liens" k="liens" errs={errs} span={3}><Multi {...p} k="liens" opts={["First mortgage", "Second mortgage / HELOC", "Tax lien", "Mechanic's lien", "Judgment", "HOA lien", "None"]} /></F>
        <F label="Estimated payoff (all liens)" k="payoff_cents" errs={errs}><Money {...p} k="payoff_cents" /></F>
        <F label="Behind on payments or in foreclosure?" k="foreclosure" errs={errs}><YN {...p} k="foreclosure" /></F>
        <F label="In an active bankruptcy?" k="bankruptcy" errs={errs}><YN {...p} k="bankruptcy" /></F>
        <F label="Occupancy" k="occupancy" errs={errs}><S {...p} k="occupancy" opts={["I live here", "Tenant occupied", "Vacant", "Family member"]} /></F>
        <F label="Part of an HOA?" k="hoa" errs={errs}><YN {...p} k="hoa" /></F>
        <F label="Built before 1978?" k="pre1978" errs={errs} desc="Triggers the federal lead-based paint disclosure."><YN {...p} k="pre1978" /></F>
      </Grid>
      <H sub="FIRPTA: when a foreign person sells U.S. real estate, the buyer must generally withhold 15% of the price for the IRS.">Tax</H>
      <Grid cols={2}>
        <F label="Is any seller a foreign person for U.S. tax purposes?" k="firpta_foreign" errs={errs}><YN {...p} k="firpta_foreign" /></F>
        <F label="Is this your primary residence (Section 121 exclusion)?" k="primary_residence" errs={errs}><YN {...p} k="primary_residence" /></F>
      </Grid>
    </>
  );
}

// ── 5. Entity ────────────────────────────────────────────────────────────
type Owner = { name: string; title: string; pct: string; dob: string; control: boolean };
function Entity({ d, set, errs }: P) {
  const p = { d, set, errs };
  const owners = (Array.isArray(d.owners) ? d.owners : []) as Owner[];
  const setOwners = (o: Owner[]) => set("owners", o);
  return (
    <>
      <h2 className="wiz-h">Entity</h2>
      <p className="small muted mt0">Only if you buy, sell, borrow or invest through an LLC, corporation, partnership, trust or self-directed IRA. FinCEN's beneficial-ownership rule asks for everyone who owns 25% or more and one person who controls the entity.</p>
      <Grid cols={3}>
        <F label="Legal entity name" k="entity_name" errs={errs} req span={2}><T {...p} k="entity_name" /></F>
        <F label="Entity type" k="entity_kind" errs={errs} req><S {...p} k="entity_kind" opts={["LLC", "Corporation", "S corporation", "Limited partnership", "General partnership", "Revocable trust", "Irrevocable trust", "Self-directed IRA / 401(k)", "Nonprofit"]} /></F>
        <F label="State of formation" k="formation_state" errs={errs} req><S {...p} k="formation_state" opts={STATES} /></F>
        <F label="Formation date" k="formation_date" errs={errs}><T {...p} k="formation_date" type="date" /></F>
        <F label={d.ein_last4 ? `EIN (•••• ${d.ein_last4})` : "EIN"} k="ein_last4" errs={errs} req>
          <input className="input" autoComplete="off" value={String(d.ein ?? "")} placeholder={d.ein_last4 ? "Enter to replace" : "12-3456789"} onChange={(e) => set("ein", e.target.value)} />
        </F>
        <F label="Principal address" k="entity_address" errs={errs} span={2}><T {...p} k="entity_address" /></F>
        <F label="Your title" k="signer_title" errs={errs}><T {...p} k="signer_title" /></F>
      </Grid>
      <H sub="Entities qualify as accredited with more than $5,000,000 in assets (not formed to buy this offering), or when every equity owner is accredited.">Entity accreditation</H>
      <Grid cols={2}>
        <F label="Total entity assets" k="entity_assets" errs={errs}><Money {...p} k="entity_assets" /></F>
        <F label="Is every equity owner an accredited investor?" k="all_owners_accredited" errs={errs}><YN {...p} k="all_owners_accredited" /></F>
        <F label="Formed for the purpose of this investment?" k="formed_for_investment" errs={errs}><YN {...p} k="formed_for_investment" /></F>
      </Grid>
      <H>Beneficial owners & control person</H>
      {errFor(errs, "owners") && <div className="alert error small">{errFor(errs, "owners")}</div>}
      <table className="tbl" style={{ marginBottom: 10 }}>
        <thead><tr><th>Full name</th><th>Title</th><th className="num">Ownership %</th><th>Date of birth</th><th>Control person</th><th /></tr></thead>
        <tbody>
          {owners.map((o, i) => {
            const up = (k2: keyof Owner, v: unknown) => setOwners(owners.map((x, j) => (j === i ? { ...x, [k2]: v } : x)));
            return (
              <tr key={i}>
                <td><input className="input" aria-label="Full name" value={o.name} onChange={(e) => up("name", e.target.value)} /></td>
                <td><input className="input" aria-label="Title" value={o.title} onChange={(e) => up("title", e.target.value)} /></td>
                <td><input className="input num" aria-label="Ownership percent" inputMode="decimal" value={o.pct} onChange={(e) => up("pct", e.target.value)} /></td>
                <td><input className="input" aria-label="Date of birth" type="date" value={o.dob} onChange={(e) => up("dob", e.target.value)} /></td>
                <td><input type="checkbox" aria-label="Control person" checked={o.control} onChange={(e) => up("control", e.target.checked)} /></td>
                <td><button className="icon-btn" aria-label="Remove owner" onClick={() => setOwners(owners.filter((_, j) => j !== i))}><Trash2 size={15} /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="btn sm" type="button" onClick={() => setOwners([...owners, { name: "", title: "", pct: "", dob: "", control: owners.length === 0 }])}><Plus size={14} /> Add owner</button>
      <div style={{ marginTop: 16 }}><Grid cols={2}>
        <UploadSlot section="entity" kind="formation" label="Articles / certificate of formation" />
        <UploadSlot section="entity" kind="operating" label="Operating agreement, bylaws or trust certificate" />
      </Grid></div>
    </>
  );
}

// ── 6. Review ────────────────────────────────────────────────────────────
function Review({ k, go }: { k: K; go: (s: StepId) => void }) {
  const r = k.derived;
  return (
    <>
      <h2 className="wiz-h">Review</h2>
      <table className="tbl" style={{ marginBottom: 20 }}>
        <thead><tr><th>Section</th><th>Status</th><th>Submitted</th><th /></tr></thead>
        <tbody>
          {STEPS.filter((s) => s.id !== "review").map((s) => {
            const sec = k.sections[s.id];
            return (
              <tr key={s.id}>
                <td style={{ fontWeight: 600 }}>{s.label}</td>
                <td><Pill s={sec?.status ?? "Not started"}>{(sec?.status ?? "not started").replace("_", " ")}</Pill></td>
                <td className="small muted">{sec?.submitted_at ? new Date(sec.submitted_at).toLocaleDateString() : "—"}</td>
                <td className="right"><button className="link-btn" onClick={() => go(s.id)}>{sec ? "Edit" : "Start"}</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div className="card card-pad">
          <div className="small muted">Regulation D</div>
          <div style={{ fontSize: 18, fontWeight: 700, margin: "4px 0" }}>{r.accredited ? "Accredited investor" : "Not accredited"}</div>
          <div className="small">{r.accredited ? r.basis.join("; ") : "You can still join Rule 506(b) offerings that admit non-accredited, sophisticated purchasers, and Reg CF offerings."}</div>
        </div>
        <div className="card card-pad">
          <div className="small muted">Regulation Crowdfunding</div>
          <div style={{ fontSize: 18, fontWeight: 700, margin: "4px 0" }}>{r.regCf.unlimited ? "No limit" : `${money0(r.regCf.remaining)} available`}</div>
          <div className="small">{r.regCf.rule}</div>
        </div>
      </div>
      <div className="notice" style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <Info size={16} style={{ flex: "none", marginTop: 1 }} />
        <span>A reviewer checks each submitted section, usually within one business day. You will get a notification when it is verified or if we need anything else. <Link href="/app/messages?new=1&subject=Verification">Message us</Link> with questions.</span>
      </div>
    </>
  );
}
