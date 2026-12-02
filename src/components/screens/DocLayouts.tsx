"use client";
// Custom form styles — QuickBooks' "Edit invoices that turn heads" editor
// over Frappe Print Format / Letter Head: Design (template, logo, color,
// font), Content (click a pencilled section on the live preview to edit it)
// and Emails (subject/body per form). Saved company-wide; every
// /app/print view and the email draft use it.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { X, Upload, Trash2 } from "lucide-react";
import { api, useApi, useToast, invalidate, Loading, wsSlug } from "@/components/ui";
import { PrintDoc, SAMPLE, KINDS, KindKey, Layout, mergeLayout, FONTS, Printable } from "@/components/print/PrintDoc";

const COLORS = ["#0077c5", "#2ca01c", "#24201a", "#716d67", "#d52b1e", "#d4731a", "#8e44ad", "#16a085", "#0e2a47", "#b8860b"];
type Section = "header" | "lines" | "totals" | "footer";

export default function DocLayouts() {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [kind, setKind] = useState<KindKey>((sp.get("kind") as KindKey) || "invoice");
  const [tab, setTab] = useState<"design" | "content" | "emails">("design");
  const [sec, setSec] = useState<Section | null>(null);
  const { data: saved, loading } = useApi<{ value: unknown }>("/api/prefs?key=doc-layout&scope=company");
  const { data: me } = useApi<{ companies: { name: string }[] }>("/api/me");
  const cname = me?.companies[0]?.name;
  const { data: co } = useApi<{ doc: Record<string, unknown> }>(cname ? `/api/doc/Company/${encodeURIComponent(cname)}` : null);
  const [L, setL] = useState<Layout | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (saved && me && (!cname || co) && !L) {
      const m = mergeLayout(saved.value);
      const c = co?.doc ?? {};
      setL({ ...m, company: { name: m.company.name || String(c.company_name ?? cname ?? ""), phone: m.company.phone || String(c.phone_no ?? ""), email: m.company.email || String(c.email ?? ""), website: m.company.website || String(c.website ?? ""), address: m.company.address ?? "" } });
    }
  }, [saved, me, co, cname, L]);
  const k = L?.kinds[kind] ?? {};
  const setK = (patch: Partial<NonNullable<Layout["kinds"][KindKey]>>) => setL((l) => l && { ...l, kinds: { ...l.kinds, [kind]: { ...(l.kinds[kind] ?? {}), ...patch } } });
  const setShow = (key: keyof Layout["show"], v: boolean) => setL((l) => l && { ...l, show: { ...l.show, [key]: v } });
  const setCo = (key: keyof Layout["company"], v: string) => setL((l) => l && { ...l, company: { ...l.company, [key]: v } });
  const kindMeta = KINDS.find((x) => x.key === kind)!;
  const sample: Printable = useMemo(() => {
    const base = { ...SAMPLE, kind, title: kindMeta.title, meta: SAMPLE.meta.map(([l, v]) => (l === "INVOICE #" ? [`${kindMeta.title.toUpperCase()} #`, v] : [l, v]) as [string, string]) };
    if (kind === "estimate") return { ...base, meta: base.meta.map(([l, v]) => (l === "Due date" ? ["Expiration date", v] : [l, v]) as [string, string]), totals: SAMPLE.totals.slice(0, 2) };
    if (kind === "receipt" || kind === "payment") return { ...base, party: { ...SAMPLE.party!, label: kind === "payment" ? "Received from" : "Sold to" }, totals: SAMPLE.totals.slice(0, 2) };
    if (kind === "bill" || kind === "purchase_order") return { ...base, party: { label: "Vendor", name: "Delta Roofing & Exteriors", lines: ["455 Commerce St", "Olive Branch, MS 38654"] } };
    return base;
  }, [kind, kindMeta]);
  const save = async () => {
    if (!L) return;
    setBusy(true);
    try {
      await api("/api/prefs", { method: "PUT", json: { key: "doc-layout", scope: "company", value: L } });
      invalidate("/api/prefs");
      toast("Form style saved");
      router.back();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    try {
      const r = await fetch("/api/files", { method: "POST", body: fd, headers: wsSlug() ? { "x-workspace": wsSlug() } : {} });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Upload failed");
      setL((l) => l && { ...l, logo: j.url });
    } catch (e) { toast((e as Error).message, "error"); }
  };

  if (loading || !L) return <div className="page"><Loading rows={8} /></div>;
  const Chk = ({ k: key, label }: { k: keyof Layout["show"]; label: string }) => (
    <label className="check-row"><input type="checkbox" checked={L.show[key]} onChange={(e) => setShow(key, e.target.checked)} /> {label}</label>
  );
  return (
    <div className="dl-shell">
      <div className="dl-top">
        <h1>Edit {kindMeta.label.toLowerCase()} that turn heads and open wallets</h1>
        <div className="row-flex">
          <label className="small muted" htmlFor="dl-kind">Form</label>
          <select id="dl-kind" className="input sm" value={kind} onChange={(e) => { setKind(e.target.value as KindKey); setSec(null); }}>
            {KINDS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
          <button className="icon-btn" aria-label="Close" onClick={() => router.back()}><X size={18} /></button>
        </div>
      </div>
      <div className="dl">
        <aside className="dl-side">
          <div className="dl-tabs" role="tablist">
            {(["design", "content", "emails"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
          </div>
          <div className="dl-side-body">
            {tab === "design" && (
              <div className="stack">
                <div className="dl-h">Template</div>
                <div className="dl-tpl">
                  {(["modern", "classic", "bold"] as const).map((t) => <button key={t} className={L.template === t ? "on" : ""} onClick={() => setL({ ...L, template: t })} style={{ ["--c" as string]: L.color }}><i />{t[0].toUpperCase() + t.slice(1)}</button>)}
                </div>
                <div className="dl-h">Logo</div>
                {L.logo ? (
                  <div className="row-flex"><img src={L.logo} alt="Logo" style={{ maxHeight: 48, maxWidth: 140, objectFit: "contain", border: "1px solid var(--line)", padding: 4 }} />
                    <button className="btn sm" onClick={() => setL({ ...L, logo: undefined })}><Trash2 size={13} /> Remove</button></div>
                ) : (
                  <label className="btn" style={{ width: "fit-content" }}><Upload size={14} /> Upload logo<input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
                )}
                <div className="seg">
                  {(["left", "right"] as const).map((p) => <button key={p} className={L.logoPos === p ? "on" : ""} onClick={() => setL({ ...L, logoPos: p })}>Logo {p}</button>)}
                </div>
                <div className="dl-h">Color</div>
                <div className="dl-swatches">
                  {COLORS.map((c) => <button key={c} aria-label={`Color ${c}`} className={L.color === c ? "on" : ""} style={{ background: c }} onClick={() => setL({ ...L, color: c })} />)}
                  <input type="color" aria-label="Custom color" value={L.color} onChange={(e) => setL({ ...L, color: e.target.value })} style={{ width: 34, height: 30, border: 0, background: "none" }} />
                </div>
                <div className="dl-h">Font</div>
                <select className="input" value={L.font} onChange={(e) => setL({ ...L, font: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
                <div className="seg">
                  {(["small", "normal", "large"] as const).map((s) => <button key={s} className={L.size === s ? "on" : ""} onClick={() => setL({ ...L, size: s })}>{s[0].toUpperCase() + s.slice(1)}</button>)}
                </div>
              </div>
            )}
            {tab === "content" && !sec && (
              <div className="small" style={{ lineHeight: 1.6 }}>
                <p>When you&apos;re ready to edit, begin on the right. Click any section with a pencil.</p>
                <p>The fields for that section appear here.</p>
                <div className="stack" style={{ marginTop: 16 }}>
                  {(["header", "lines", "totals", "footer"] as Section[]).map((s) => <button key={s} className="btn" onClick={() => setSec(s)} style={{ justifyContent: "flex-start" }}>Edit {s === "lines" ? "line items" : s}</button>)}
                </div>
              </div>
            )}
            {tab === "content" && sec === "header" && (
              <div className="stack">
                <button className="link" onClick={() => setSec(null)}>← All sections</button>
                <div className="dl-h">Form title</div>
                <input className="input" value={k.title ?? ""} placeholder={kindMeta.title} onChange={(e) => setK({ title: e.target.value })} />
                <div className="dl-h">Company</div>
                {(["name", "phone", "email", "website"] as const).map((f) => (
                  <label key={f} className="field"><span className="field-label">{f[0].toUpperCase() + f.slice(1)}</span><input className="input" value={L.company[f] ?? ""} onChange={(e) => setCo(f, e.target.value)} /></label>
                ))}
                <label className="field"><span className="field-label">Address</span><textarea className="input" rows={3} value={L.company.address ?? ""} onChange={(e) => setCo("address", e.target.value)} /></label>
                <div className="dl-h">Show on form</div>
                <Chk k="phone" label="Phone" /><Chk k="email" label="Email" /><Chk k="website" label="Website" /><Chk k="address" label="Company address" />
                <Chk k="shipTo" label="Shipping address" /><Chk k="terms" label="Terms" /><Chk k="dueDate" label="Due / expiration date" />
              </div>
            )}
            {tab === "content" && sec === "lines" && (
              <div className="stack">
                <button className="link" onClick={() => setSec(null)}>← All sections</button>
                <div className="dl-h">Columns</div>
                <Chk k="lineDate" label="Date" /><Chk k="activity" label="Product / service" /><Chk k="description" label="Description" /><Chk k="qty" label="Quantity" /><Chk k="rate" label="Rate" />
                <p className="small muted">Amount always shows.</p>
              </div>
            )}
            {tab === "content" && sec === "totals" && (
              <div className="stack">
                <button className="link" onClick={() => setSec(null)}>← All sections</button>
                <div className="dl-h">Totals</div>
                <Chk k="inWords" label="Show total in words" />
                <p className="small muted">Subtotal, discount, taxes, payments and balance due come from the document.</p>
              </div>
            )}
            {tab === "content" && sec === "footer" && (
              <div className="stack">
                <button className="link" onClick={() => setSec(null)}>← All sections</button>
                <label className="field"><span className="field-label">Message to customer</span><textarea className="input" rows={4} value={k.message ?? ""} onChange={(e) => setK({ message: e.target.value })} /></label>
                <label className="field"><span className="field-label">Footer</span><textarea className="input" rows={2} value={k.footer ?? ""} onChange={(e) => setK({ footer: e.target.value })} placeholder="License #, payment instructions, legal text" /></label>
                <Chk k="signature" label="Acceptance signature lines" />
              </div>
            )}
            {tab === "emails" && (
              <div className="stack">
                <p className="small muted">Used for the email draft on every {kindMeta.title.toLowerCase()}. Placeholders: {"{number}"}, {"{party}"}, {"{company}"}.</p>
                <label className="field"><span className="field-label">Subject</span><input className="input" value={k.emailSubject ?? ""} onChange={(e) => setK({ emailSubject: e.target.value })} /></label>
                <label className="field"><span className="field-label">Message</span><textarea className="input" rows={9} value={k.emailBody ?? ""} onChange={(e) => setK({ emailBody: e.target.value })} /></label>
              </div>
            )}
          </div>
        </aside>
        <div className="dl-preview">
          <div className="print-page"><PrintDoc p={sample} layout={L} editable={tab === "content"} onEdit={(s) => { setTab("content"); setSec(s); }} /></div>
        </div>
        <div className="dl-foot">
          <button className="btn" onClick={() => window.print()}>Preview PDF</button>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Done"}</button>
        </div>
      </div>
    </div>
  );
}
