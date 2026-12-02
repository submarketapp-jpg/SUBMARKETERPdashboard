"use client";
// /app/print/<doctype>/<name> — Frappe's /printview, QuickBooks-styled:
// the document in the company's custom form style with Print / Save as PDF,
// Customize, and an email draft (subject + body from the layout) the user
// can copy into their mail client.
import Link from "next/link";
import { useMemo, useState } from "react";
import { Printer, Palette, ChevronLeft, Mail, Copy } from "lucide-react";
import { useApi, Loading, ErrorBox, Modal, useToast } from "@/components/ui";
import { PrintDoc, toPrintable, mergeLayout, Layout } from "@/components/print/PrintDoc";
import { displayValue } from "@/lib/client";

type Doc = Record<string, unknown>;
type Field = { fieldname: string; label: string; fieldtype: string; hidden?: boolean };
const LAYOUT = new Set(["Section Break", "Column Break", "Tab Break", "HTML", "Button", "Table", "Table MultiSelect", "Heading", "Fold", "Image", "Attach Image", "Code", "Text Editor", "HTML Editor", "Markdown Editor", "Password", "Geolocation", "Signature"]);
const enc = encodeURIComponent;
const slug = (d: string) => d.toLowerCase().replace(/ /g, "-");

export default function PrintView({ doctype, name }: { doctype: string; name: string }) {
  const { data, error } = useApi<{ doc: Doc; children: Record<string, Doc[]> }>(`/api/doc/${enc(doctype)}/${enc(name)}`);
  const { data: meta } = useApi<{ fields: Field[]; title_field?: string }>(`/api/meta/${enc(doctype)}`);
  const { data: lay } = useApi<{ value: unknown }>("/api/prefs?key=doc-layout&scope=company");
  const { data: me } = useApi<{ companies: { name: string }[] }>("/api/me");
  const doc = data?.doc;
  const partyType = doc ? (doc.customer || doc.party_type === "Customer" || doc.quotation_to === "Customer" ? "Customer" : doc.supplier || doc.party_type === "Supplier" ? "Supplier" : null) : null;
  const partyName = doc ? String(doc.customer ?? doc.supplier ?? doc.party ?? doc.party_name ?? "") : "";
  const { data: party } = useApi<{ doc: Doc }>(partyType && partyName ? `/api/doc/${partyType}/${enc(partyName)}` : null);
  const companyName = String(doc?.company ?? me?.companies[0]?.name ?? "");
  const { data: co } = useApi<{ doc: Doc }>(companyName ? `/api/doc/Company/${enc(companyName)}` : null);
  const [mail, setMail] = useState(false);
  const toast = useToast();

  const layout: Layout = useMemo(() => {
    const l = mergeLayout(lay?.value);
    const c = co?.doc ?? {};
    return { ...l, company: { name: l.company.name || String(c.company_name ?? companyName), phone: l.company.phone || String(c.phone_no ?? ""), email: l.company.email || String(c.email ?? ""), website: l.company.website || String(c.website ?? ""), address: l.company.address ?? "" } };
  }, [lay, co, companyName]);
  const p = useMemo(() => (doc ? toPrintable(doctype, doc, data?.children ?? {}, party?.doc ?? null, (k) => layout.kinds[k]?.title) : null), [doc, data, party, doctype, layout]);
  const fields: [string, string][] = useMemo(() => {
    if (!p || p.kind !== "other" || !doc || !meta) return [];
    return meta.fields.filter((f) => !LAYOUT.has(f.fieldtype) && !f.hidden && doc[f.fieldname] !== null && doc[f.fieldname] !== undefined && doc[f.fieldname] !== "" && doc[f.fieldname] !== 0 && doc[f.fieldname] !== false)
      .map((f) => [f.label || f.fieldname, displayValue(f.fieldtype, doc[f.fieldname])] as [string, string]);
  }, [p, doc, meta]);
  const k = p ? layout.kinds[p.kind] ?? {} : {};
  const fill = (t?: string) => (t ?? "").replace(/\{number\}/g, name).replace(/\{company\}/g, layout.company.name ?? "").replace(/\{party\}/g, p?.party?.name ?? "");
  const email = String(party?.doc?.email_id ?? doc?.contact_email ?? "");

  return (
    <div className="print-wrap">
      <div className="print-bar no-print">
        <Link className="btn ghost" href={`/app/${slug(doctype)}/${enc(name)}`}><ChevronLeft size={15} /> Back to {doctype.toLowerCase()}</Link>
        <div className="row-flex">
          <Link className="btn" href={`/app/doc-layouts${p && p.kind !== "other" ? `?kind=${p.kind}` : ""}`}><Palette size={15} /> Customize</Link>
          {p && p.kind !== "other" && <button className="btn" onClick={() => setMail(true)}><Mail size={15} /> Email</button>}
          <button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</button>
        </div>
      </div>
      {error && <div className="page"><ErrorBox error={error} /></div>}
      {!p && !error && <div className="page"><Loading rows={8} /></div>}
      {p && <div className="print-page"><PrintDoc p={p} layout={layout} fields={fields} /></div>}
      {mail && p && (
        <Modal title={`Email ${p.title.toLowerCase()}`} onClose={() => setMail(false)} footer={<>
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(`${fill(k.emailSubject)}\n\n${fill(k.emailBody)}`); toast("Copied"); }}><Copy size={14} /> Copy</button>
          <a className="btn primary" href={`mailto:${enc(email)}?subject=${enc(fill(k.emailSubject))}&body=${enc(fill(k.emailBody) + `\n\n${typeof window !== "undefined" ? window.location.href : ""}`)}`}>Open in mail app</a>
        </>}>
          <div className="stack">
            <div className="small muted">Opens your mail app with this message. Attach the PDF (Print → Save as PDF). Built-in sending isn't configured for this workspace.</div>
            <label className="field"><span className="field-label">To</span><input className="input" readOnly value={email || "No email on file"} /></label>
            <label className="field"><span className="field-label">Subject</span><input className="input" readOnly value={fill(k.emailSubject)} /></label>
            <label className="field"><span className="field-label">Message</span><textarea className="input" rows={7} readOnly value={fill(k.emailBody)} /></label>
          </div>
        </Modal>
      )}
    </div>
  );
}
