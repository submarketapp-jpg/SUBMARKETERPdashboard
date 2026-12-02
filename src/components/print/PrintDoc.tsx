"use client";
// PrintDoc — the customer-facing document (invoice, estimate, sales
// receipt, bill, purchase order, payment, journal, loan…) rendered with the
// company's Custom form styles (Settings → Custom form styles). The same
// component drives /app/print/<doctype>/<name> and the live preview in the
// layout editor, so what you design is exactly what prints.
import { ReactNode } from "react";
import { money, fmtDate } from "@/components/ui";

export type KindKey = "invoice" | "estimate" | "receipt" | "order" | "bill" | "purchase_order" | "payment" | "journal" | "credit" | "other";
export const KINDS: { key: KindKey; label: string; title: string }[] = [
  { key: "invoice", label: "Invoices", title: "Invoice" },
  { key: "estimate", label: "Estimates", title: "Estimate" },
  { key: "receipt", label: "Sales receipts", title: "Sales Receipt" },
  { key: "order", label: "Sales orders", title: "Sales Order" },
  { key: "credit", label: "Credit memos", title: "Credit Memo" },
  { key: "purchase_order", label: "Purchase orders", title: "Purchase Order" },
  { key: "bill", label: "Bills & expenses", title: "Bill" },
  { key: "payment", label: "Payments", title: "Payment Receipt" },
];
export type Layout = {
  template: "modern" | "classic" | "bold";
  color: string;
  font: string;
  logo?: string;
  logoPos: "left" | "right";
  size: "small" | "normal" | "large";
  company: { name?: string; phone?: string; email?: string; website?: string; address?: string };
  show: Record<"phone" | "email" | "website" | "address" | "shipTo" | "terms" | "dueDate" | "lineDate" | "activity" | "description" | "qty" | "rate" | "signature" | "inWords", boolean>;
  kinds: Partial<Record<KindKey, { title?: string; message?: string; footer?: string; emailSubject?: string; emailBody?: string }>>;
};
export const DEFAULT_LAYOUT: Layout = {
  template: "modern", color: "#0077c5", font: "Inter", logoPos: "left", size: "normal",
  company: {},
  show: { phone: true, email: true, website: false, address: true, shipTo: false, terms: true, dueDate: true, lineDate: false, activity: true, description: true, qty: true, rate: true, signature: false, inWords: false },
  kinds: {
    invoice: { message: "Thank you for your business.", emailSubject: "Invoice {number} from {company}", emailBody: "Dear {party},\n\nHere's your invoice. We appreciate your prompt payment.\n\nThanks for your business!\n{company}" },
    estimate: { message: "We look forward to working with you.", emailSubject: "Estimate {number} from {company}", emailBody: "Dear {party},\n\nPlease review the estimate below. Feel free to contact us if you have any questions.\n\n{company}" },
    receipt: { message: "Thank you — payment received.", emailSubject: "Sales receipt {number} from {company}", emailBody: "Dear {party},\n\nYour receipt is attached. Thank you for your business!\n\n{company}" },
  },
};
export const FONTS = ["Inter", "Georgia", "Helvetica", "Times New Roman", "Courier New", "Trebuchet MS", "Verdana"];
export function mergeLayout(v: unknown): Layout {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Layout>;
  return { ...DEFAULT_LAYOUT, ...o, company: { ...DEFAULT_LAYOUT.company, ...(o.company ?? {}) }, show: { ...DEFAULT_LAYOUT.show, ...(o.show ?? {}) }, kinds: { ...DEFAULT_LAYOUT.kinds, ...(o.kinds ?? {}) } };
}

export type Printable = {
  kind: KindKey;
  title: string;
  number: string;
  status?: string;
  party?: { label: string; name: string; lines: string[] };
  shipTo?: { label: string; lines: string[] };
  meta: [string, string][];
  columns: { key: string; label: string; right?: boolean; show?: keyof Layout["show"] }[];
  lines: Record<string, ReactNode>[];
  totals: [string, string, boolean?][];
  inWords?: string;
  memo?: string;
  fields?: [string, string][];
};

type Doc = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Map a Frappe document (+ child rows, party, company) to the printable model. */
export function toPrintable(doctype: string, doc: Doc, children: Record<string, Doc[]>, party: Doc | null, layoutTitle?: (k: KindKey) => string | undefined): Printable {
  const out = (kind: KindKey, fallback: string): Pick<Printable, "kind" | "title" | "number" | "status"> => ({ kind, title: layoutTitle?.(kind) || fallback, number: s(doc.name), status: s(doc.status) });
  const partyBlock = (label: string, name: string): Printable["party"] => {
    const lines = [s(party?.primary_address ?? doc.address_display ?? doc.customer_address ?? doc.supplier_address).replace(/<br\s*\/?>/g, "\n"), s(party?.email_id ?? doc.contact_email), s(party?.mobile_no ?? doc.contact_mobile)]
      .flatMap((x) => x.split("\n")).map((x) => x.trim()).filter(Boolean);
    return { label, name, lines };
  };
  const itemCols: Printable["columns"] = [
    { key: "date", label: "Date", show: "lineDate" },
    { key: "activity", label: "Activity", show: "activity" },
    { key: "description", label: "Description", show: "description" },
    { key: "qty", label: "Qty", right: true, show: "qty" },
    { key: "rate", label: "Rate", right: true, show: "rate" },
    { key: "amount", label: "Amount", right: true },
  ];
  const itemLines = (rows: Doc[]) => rows.map((r) => ({
    date: fmtDate(r.service_start_date ?? r.delivery_date ?? r.schedule_date ?? doc.posting_date ?? doc.transaction_date),
    activity: s(r.item_name ?? r.item_code),
    description: s(r.description).replace(/<[^>]+>/g, " ").trim(),
    qty: s(r.qty),
    rate: money(r.rate),
    amount: money(r.amount),
  }));
  const taxTotals = (): [string, string, boolean?][] => {
    const t: [string, string, boolean?][] = [["Subtotal", money(doc.total ?? doc.net_total)]];
    if (Number(doc.discount_amount)) t.push(["Discount", `-${money(doc.discount_amount)}`]);
    for (const tx of children.taxes ?? []) t.push([s(tx.description || tx.account_head).replace(/ - [A-Z]+$/, ""), money(tx.tax_amount)]);
    t.push(["Total", money(doc.grand_total), true]);
    return t;
  };
  const sell = ["Sales Invoice", "Quotation", "Sales Order", "Delivery Note", "POS Invoice"];
  const buy = ["Purchase Invoice", "Purchase Order", "Purchase Receipt", "Supplier Quotation"];
  if (sell.includes(doctype) || buy.includes(doctype)) {
    const isBuy = buy.includes(doctype);
    const isReceipt = doctype === "Sales Invoice" && (Number(doc.is_pos) === 1 || doc.is_pos === true);
    const isCredit = Number(doc.is_return) === 1 || doc.is_return === true;
    const kind: KindKey = doctype === "Quotation" ? "estimate" : doctype === "Sales Order" ? "order" : doctype === "Purchase Order" ? "purchase_order" : isBuy ? "bill" : isCredit ? "credit" : isReceipt ? "receipt" : "invoice";
    const fallback = KINDS.find((k) => k.key === kind)?.title ?? doctype;
    const pname = s(party?.customer_name ?? party?.supplier_name ?? doc.customer_name ?? doc.supplier_name ?? doc.party_name ?? doc.customer ?? doc.supplier);
    const meta: [string, string][] = [[`${fallback.toUpperCase()} #`, s(doc.name)], ["Date", fmtDate(doc.posting_date ?? doc.transaction_date)]];
    const due = doc.due_date ?? doc.valid_till ?? doc.delivery_date ?? doc.schedule_date;
    if (due) meta.push([doctype === "Quotation" ? "Expiration date" : doctype.includes("Order") ? "Delivery date" : "Due date", fmtDate(due)]);
    if (doc.payment_terms_template) meta.push(["Terms", s(doc.payment_terms_template)]);
    if (isReceipt && doc.mode_of_payment) meta.push(["Payment method", s(doc.mode_of_payment)]);
    if (doc.po_no) meta.push(["P.O. number", s(doc.po_no)]);
    const totals = taxTotals();
    if (doctype === "Sales Invoice" || doctype === "Purchase Invoice") {
      const paid = Number(doc.grand_total ?? 0) - Number(doc.outstanding_amount ?? 0);
      if (paid > 0 && !isReceipt) totals.push(["Payment", `-${money(paid)}`]);
      if (!isReceipt) totals.push(["Balance due", money(doc.outstanding_amount), true]);
    }
    return {
      ...out(kind, fallback),
      party: partyBlock(isBuy ? "Vendor" : isReceipt ? "Sold to" : "Bill to", pname),
      shipTo: doc.shipping_address ? { label: "Ship to", lines: s(doc.shipping_address).replace(/<br\s*\/?>/g, "\n").split("\n").filter(Boolean) } : undefined,
      meta, columns: itemCols, lines: itemLines(children.items ?? []), totals,
      inWords: s(doc.in_words), memo: s(doc.terms ?? doc.remarks),
    };
  }
  if (doctype === "Payment Entry") {
    const recv = doc.payment_type !== "Pay";
    return {
      ...out("payment", recv ? "Payment Receipt" : "Payment"),
      party: partyBlock(recv ? "Received from" : "Paid to", s(doc.party_name ?? doc.party)),
      meta: [["Payment #", s(doc.name)], ["Date", fmtDate(doc.posting_date)], ["Method", s(doc.mode_of_payment)], ...(doc.reference_no ? [["Reference no.", s(doc.reference_no)] as [string, string]] : [])],
      columns: [{ key: "type", label: "Applied to" }, { key: "ref", label: "Number" }, { key: "total", label: "Original amount", right: true }, { key: "amount", label: "Payment", right: true }],
      lines: (children.references ?? []).map((r) => ({ type: s(r.reference_doctype), ref: s(r.reference_name), total: money(r.total_amount), amount: money(r.allocated_amount) })),
      totals: [["Amount", money(recv ? doc.received_amount ?? doc.paid_amount : doc.paid_amount), true], ...(Number(doc.unallocated_amount) ? [["Unapplied", money(doc.unallocated_amount)] as [string, string]] : [])],
      memo: s(doc.remarks),
    };
  }
  if (doctype === "Journal Entry") {
    const rows = children.accounts ?? [];
    return {
      ...out("journal", "Journal Entry"),
      meta: [["Journal #", s(doc.name)], ["Date", fmtDate(doc.posting_date)], ["Type", s(doc.voucher_type)]],
      columns: [{ key: "account", label: "Account" }, { key: "party", label: "Name" }, { key: "memo", label: "Description" }, { key: "debit", label: "Debit", right: true }, { key: "credit", label: "Credit", right: true }],
      lines: rows.map((r) => ({ account: s(r.account), party: s(r.party), memo: s(r.user_remark), debit: Number(r.debit_in_account_currency ?? r.debit) ? money(r.debit_in_account_currency ?? r.debit) : "", credit: Number(r.credit_in_account_currency ?? r.credit) ? money(r.credit_in_account_currency ?? r.credit) : "" })),
      totals: [["Total debits", money(doc.total_debit)], ["Total credits", money(doc.total_credit)]],
      memo: s(doc.user_remark),
    };
  }
  return { ...out("other", doctype), meta: [["Number", s(doc.name)]], columns: [], lines: [], totals: [] };
}

export const SAMPLE: Printable = {
  kind: "invoice", title: "Invoice", number: "1001",
  party: { label: "Bill to", name: "Smith Property Group", lines: ["123 Main Street", "Southaven, MS 38671", "accounts@smithpg.com"] },
  shipTo: { label: "Ship to", lines: ["3870 Faronia Rd", "Memphis, TN 38116"] },
  meta: [["INVOICE #", "1001"], ["Date", "12/01/2026"], ["Due date", "12/31/2026"], ["Terms", "Net 30"]],
  columns: [
    { key: "date", label: "Date", show: "lineDate" }, { key: "activity", label: "Activity", show: "activity" }, { key: "description", label: "Description", show: "description" },
    { key: "qty", label: "Qty", right: true, show: "qty" }, { key: "rate", label: "Rate", right: true, show: "rate" }, { key: "amount", label: "Amount", right: true },
  ],
  lines: [
    { date: "12/01/2026", activity: "Assignment fee", description: "Contract assignment — 3870 Faronia Rd", qty: "1", rate: "12,500.00", amount: "12,500.00" },
    { date: "12/01/2026", activity: "Transaction coordination", description: "Closing coordination and title follow-up", qty: "2", rate: "225.00", amount: "450.00" },
  ],
  totals: [["Subtotal", "12,950.00"], ["Total", "12,950.00", true], ["Balance due", "$12,950.00", true]],
  inWords: "USD Twelve Thousand Nine Hundred Fifty only.",
};

export function PrintDoc({ p, layout, editable, onEdit, fields }: { p: Printable; layout: Layout; editable?: boolean; onEdit?: (section: "header" | "lines" | "totals" | "footer") => void; fields?: [string, string][] }) {
  const L = layout;
  const k = L.kinds[p.kind] ?? {};
  const cols = p.columns.filter((c) => !c.show || L.show[c.show]);
  const co = L.company;
  const fs = L.size === "small" ? 11.5 : L.size === "large" ? 14 : 12.5;
  const Sec = ({ id, children, className = "" }: { id: "header" | "lines" | "totals" | "footer"; children: ReactNode; className?: string }) =>
    editable ? <div className={`pd-sec edit ${className}`} onClick={() => onEdit?.(id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onEdit?.(id)} aria-label={`Edit ${id}`}>{children}<span className="pd-pencil" aria-hidden>✎</span></div> : <div className={`pd-sec ${className}`}>{children}</div>;
  const logo = L.logo ? <img src={L.logo} alt="" className="pd-logo" /> : null;
  return (
    <div className={`pd pd-${L.template}`} style={{ fontFamily: `${L.font}, system-ui, sans-serif`, fontSize: fs, ["--pd" as string]: L.color }}>
      {L.template === "bold" && <div className="pd-band" />}
      <Sec id="header">
        <div className="pd-top" style={{ flexDirection: L.logoPos === "right" ? "row-reverse" : "row" }}>
          <div className="pd-co">
            {L.logoPos === "left" && logo}
            <strong className="pd-co-name">{co.name}</strong>
            {L.show.address && co.address && <div className="pd-pre">{co.address}</div>}
            {L.show.phone && co.phone && <div>{co.phone}</div>}
            {L.show.email && co.email && <div>{co.email}</div>}
            {L.show.website && co.website && <div>{co.website}</div>}
          </div>
          {L.logoPos === "right" && logo}
        </div>
        <h2 className="pd-title">{k.title || p.title}</h2>
        <div className="pd-head">
          <div className="row-flex" style={{ alignItems: "flex-start", gap: 40 }}>
            {p.party && <div><div className="pd-lbl">{p.party.label}</div><div>{p.party.name}</div>{p.party.lines.map((x, i) => <div key={i}>{x}</div>)}</div>}
            {L.show.shipTo && p.shipTo && <div><div className="pd-lbl">{p.shipTo.label}</div>{p.shipTo.lines.map((x, i) => <div key={i}>{x}</div>)}</div>}
          </div>
          <table className="pd-meta"><tbody>
            {p.meta.filter(([l]) => (L.show.dueDate || !/due|expiration/i.test(l)) && (L.show.terms || l !== "Terms")).map(([l, v]) => <tr key={l}><th>{l.toUpperCase()}</th><td>{v}</td></tr>)}
          </tbody></table>
        </div>
      </Sec>
      {cols.length > 0 && (
        <Sec id="lines">
          <table className="pd-lines">
            <thead><tr>{cols.map((c) => <th key={c.key} className={c.right ? "r" : ""}>{c.label}</th>)}</tr></thead>
            <tbody>
              {p.lines.length === 0 && <tr><td colSpan={cols.length} className="muted">No lines</td></tr>}
              {p.lines.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} className={c.right ? "r" : ""}>{r[c.key]}</td>)}</tr>)}
            </tbody>
          </table>
        </Sec>
      )}
      {fields && fields.length > 0 && (
        <div className="pd-sec"><table className="pd-fields"><tbody>{fields.map(([l, v]) => <tr key={l}><th>{l}</th><td className="pd-pre">{v}</td></tr>)}</tbody></table></div>
      )}
      <div className="pd-bottom">
        <div className="pd-msg">
          {(k.message || p.memo) && <Sec id="footer"><>{k.message && <div className="pd-pre">{k.message}</div>}{p.memo && <div className="pd-pre muted" style={{ marginTop: 6 }}>{p.memo}</div>}</></Sec>}
        </div>
        {p.totals.length > 0 && (
          <Sec id="totals" className="pd-totals">
            <table><tbody>
              {p.totals.map(([l, v, b], i) => <tr key={i} className={b ? "b" : ""}><th>{l.toUpperCase()}</th><td>{v}</td></tr>)}
            </tbody></table>
            {L.show.inWords && p.inWords && <div className="small muted" style={{ marginTop: 6 }}>{p.inWords}</div>}
          </Sec>
        )}
      </div>
      {L.show.signature && <div className="pd-sign"><div>Accepted by</div><div>Accepted date</div></div>}
      {k.footer && <div className="pd-foot pd-pre">{k.footer}</div>}
    </div>
  );
}
