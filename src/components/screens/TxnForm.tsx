"use client";
// TxnForm — the QuickBooks transaction sheet (Invoice.html, Create
// Estimate.html, sales receipt.html, bills.html, Expenses.html, write
// check.html) on top of Frappe DocTypes:
//   invoice  → Sales Invoice           estimate → Quotation
//   receipt  → Sales Invoice (is_pos)  bill     → Purchase Invoice
//   expense  → Purchase Invoice (is_paid)  check → Purchase Invoice (is_paid, Check)
//   po       → Purchase Order
// Cream header with party + meta, line grid(s), notes, totals with
// discount + sales tax, sticky action bar. "Save" keeps a draft (docstatus
// 0); "Save and post" submits and posts to the general ledger.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Trash2, Plus, X, ChevronDown, Printer, Copy, Ban, GripVertical, HandCoins } from "lucide-react";
import { api, money, today, addDays, useToast, invalidate, Pill, docStatus, Loading, ErrorBox, Menu, useApi } from "@/components/ui";
import { LinkControl, CurrencyInput, Doc, Field } from "@/components/desk/controls";
import { docHref } from "@/nav";

export type Kind = "invoice" | "estimate" | "receipt" | "bill" | "expense" | "check" | "po" | "credit";
type Cfg = {
  doctype: string; title: string; party: "customer" | "supplier" | "party_name"; partyDoctype: string; partyLabel: string;
  dateField: string; dueField?: string; dueLabel?: string; numberLabel: string; refField?: string; refLabel?: string;
  sales: boolean; paid?: boolean; mode?: string; lineMode: "items" | "split"; listHref: string; extra?: Doc;
};
const CFG: Record<Kind, Cfg> = {
  invoice: { doctype: "Sales Invoice", title: "Invoice", party: "customer", partyDoctype: "Customer", partyLabel: "Customer", dateField: "posting_date", dueField: "due_date", dueLabel: "Due date", numberLabel: "Invoice no.", sales: true, lineMode: "items", listHref: "/app/invoices" },
  credit: { doctype: "Sales Invoice", title: "Credit memo", party: "customer", partyDoctype: "Customer", partyLabel: "Customer", dateField: "posting_date", numberLabel: "Credit no.", sales: true, lineMode: "items", listHref: "/app/invoices", extra: { is_return: 1 } },
  receipt: { doctype: "Sales Invoice", title: "Sales receipt", party: "customer", partyDoctype: "Customer", partyLabel: "Customer", dateField: "posting_date", numberLabel: "Sales receipt no.", sales: true, paid: true, lineMode: "items", listHref: "/app/receipts", extra: { is_pos: 1 } },
  estimate: { doctype: "Quotation", title: "Estimate", party: "party_name", partyDoctype: "Customer", partyLabel: "Customer", dateField: "transaction_date", dueField: "valid_till", dueLabel: "Expiration date", numberLabel: "Estimate no.", sales: true, lineMode: "items", listHref: "/app/estimates", extra: { quotation_to: "Customer", order_type: "Sales" } },
  bill: { doctype: "Purchase Invoice", title: "Bill", party: "supplier", partyDoctype: "Supplier", partyLabel: "Vendor", dateField: "posting_date", dueField: "due_date", dueLabel: "Due date", numberLabel: "Bill no.", refField: "bill_no", refLabel: "Bill no.", sales: false, lineMode: "split", listHref: "/app/bills" },
  expense: { doctype: "Purchase Invoice", title: "Expense", party: "supplier", partyDoctype: "Supplier", partyLabel: "Payee", dateField: "posting_date", numberLabel: "Expense no.", refField: "bill_no", refLabel: "Ref no.", sales: false, paid: true, lineMode: "split", listHref: "/app/expenses", extra: { is_paid: 1 } },
  check: { doctype: "Purchase Invoice", title: "Check", party: "supplier", partyDoctype: "Supplier", partyLabel: "Payee", dateField: "posting_date", numberLabel: "Check no.", refField: "bill_no", refLabel: "Check no.", sales: false, paid: true, mode: "Check", lineMode: "split", listHref: "/app/expenses", extra: { is_paid: 1 } },
  po: { doctype: "Purchase Order", title: "Purchase order", party: "supplier", partyDoctype: "Supplier", partyLabel: "Vendor", dateField: "transaction_date", dueField: "schedule_date", dueLabel: "Expected date", numberLabel: "P.O. no.", sales: false, lineMode: "items", listHref: "/app/purchase-order" },
};

export function kindFor(doctype: string, doc: Doc | null, q: string | null): Kind {
  if (q && q in CFG && CFG[q as Kind].doctype === doctype) return q as Kind;
  if (doctype === "Quotation") return "estimate";
  if (doctype === "Purchase Order") return "po";
  if (doctype === "Sales Invoice") return doc?.is_pos ? "receipt" : doc?.is_return ? "credit" : "invoice";
  if (doctype === "Purchase Invoice") return doc?.is_paid ? (doc?.mode_of_payment === "Check" ? "check" : "expense") : "bill";
  return "invoice";
}

type Line = { item_code?: string | null; item_name?: string; description?: string; qty?: number; rate?: number | null; amount?: number | null; uom?: string; expense_account?: string | null; income_account?: string | null; _cat?: boolean; [k: string]: unknown };
const TERMS: [string, number][] = [["Due on receipt", 0], ["Net 15", 15], ["Net 30", 30], ["Net 60", 60]];
const lineAmt = (l: Line) => (l._cat ? Number(l.amount ?? 0) : Math.round(Number(l.qty ?? 0) * Number(l.rate ?? 0)));
export const fakeField = (fieldname: string, options: string): Field => ({ fieldname, label: fieldname, fieldtype: "Link", options, reqd: false, in_list_view: false, idx: 0, depends_on: "", mandatory_depends_on: "", read_only_depends_on: "", fetch_from: "", default_value: "", description: "", hidden: false, read_only: false, in_standard_filter: false, collapsible: false });

export default function TxnForm({ doctype, name, kind: kindProp }: { doctype: string; name: string | null; kind?: string | null }) {
  const router = useRouter();
  const sp = useSearchParams();
  const kindParam = kindProp ?? sp.get("kind");
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [cats, setCats] = useState<Line[]>([]);
  const [taxAccount, setTaxAccount] = useState<string | null>(null);
  const [taxRate, setTaxRate] = useState<number>(0);
  const [discPct, setDiscPct] = useState<number>(0);
  const [terms, setTerms] = useState("Net 30");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [party, setParty] = useState<Doc | null>(null);
  const kind = kindFor(doctype, doc, kindParam ?? null);
  const cfg = CFG[kind];
  const company = useApi<{ companies: { name: string }[] }>("/api/me");
  const companyName = company.data?.companies?.[0]?.name;

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        if (name) {
          const r = await api<{ doc: Doc; children: Record<string, Line[]> }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`);
          if (off) return;
          setDoc(r.doc);
          const items = (r.children.items ?? []) as Line[];
          const k = kindFor(doctype, r.doc, kindParam ?? null);
          if (CFG[k].lineMode === "split") {
            setCats(items.filter((i) => !i.item_code).map((i) => ({ ...i, _cat: true })));
            setLines(items.filter((i) => i.item_code));
          } else setLines(items);
          const tx = (r.children.taxes ?? [])[0] as Doc | undefined;
          if (tx) { setTaxAccount(String(tx.account_head ?? "")); setTaxRate(Number(tx.rate ?? 0)); }
          setDiscPct(Number(r.doc.additional_discount_percentage ?? 0));
        } else {
          const p = new URLSearchParams(location.search);
          const c = CFG[kindFor(doctype, null, kindParam ?? null)];
          const d: Doc = { ...(c.extra ?? {}), [c.dateField]: today() };
          if (c.dueField) d[c.dueField] = addDays(today(), 30);
          if (c.mode) d.mode_of_payment = c.mode;
          for (const [k, v] of p.entries()) if (!["kind", "from_doctype", "from_name"].includes(k)) d[k] = /^\d+$/.test(v) && k.startsWith("is_") ? Number(v) : v;
          if (p.get("from_doctype") && p.get("from_name")) {
            const m = await api<{ payload: Doc }>(`/api/doc/${encodeURIComponent(doctype)}/map-from?source_doctype=${encodeURIComponent(p.get("from_doctype")!)}&source_name=${encodeURIComponent(p.get("from_name")!)}`);
            Object.assign(d, m.payload);
            const its = (m.payload.items as Line[]) ?? [];
            if (c.lineMode === "split") { setCats(its.filter((i) => !i.item_code).map((i) => ({ ...i, _cat: true }))); setLines(its.filter((i) => i.item_code)); } else setLines(its);
            delete d.items;
          }
          if (off) return;
          setDoc(d);
          if (c.lineMode === "split") setCats([{ _cat: true, qty: 1 }, { _cat: true, qty: 1 }]);
          else setLines((l) => (l.length ? l : [{ qty: 1 }, { qty: 1 }]));
        }
      } catch (e) { setLoadErr((e as Error).message); }
    })();
    return () => { off = true; };
  }, [doctype, name, kindParam]);

  const partyName = doc ? String(doc[cfg.party] ?? "") : "";
  useEffect(() => {
    if (!partyName) { setParty(null); return; }
    api<{ doc: Doc }>(`/api/doc/${cfg.partyDoctype}/${encodeURIComponent(partyName)}`).then((r) => setParty(r.doc)).catch(() => setParty(null));
  }, [partyName, cfg.partyDoctype]);

  const ds = Number(doc?.docstatus ?? 0);
  const ro = ds !== 0;
  const subtotal = useMemo(() => [...lines, ...cats].reduce((s, l) => s + lineAmt(l), 0), [lines, cats]);
  const discount = Math.round(subtotal * discPct / 100);
  const taxable = subtotal - discount;
  const tax = taxAccount ? Math.round(taxable * taxRate / 100) : 0;
  const total = taxable + tax;
  const balance = doc && ds === 1 && doc.outstanding_amount !== undefined && doc.outstanding_amount !== null ? Number(doc.outstanding_amount) : total;

  const set = (k: string, v: unknown) => setDoc((d) => ({ ...(d ?? {}), [k]: v }));
  const setDate = (v: string) => {
    set(cfg.dateField, v);
    if (cfg.dueField === "due_date") { const t = TERMS.find(([n]) => n === terms); if (t) set("due_date", addDays(v, t[1])); }
  };

  const pickItem = async (i: number, code: string | null) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, item_code: code } : l)));
    if (!code) return;
    try {
      const r = await api<{ doc: Doc }>(`/api/doc/Item/${encodeURIComponent(code)}`);
      const it = r.doc;
      const rate = Number((cfg.sales ? it.standard_rate : it.last_purchase_rate || it.valuation_rate || it.standard_rate) ?? 0);
      setLines((ls) => ls.map((l, j) => (j === i ? { ...l, item_code: code, item_name: String(it.item_name ?? code), description: l.description || String(it.description ?? it.item_name ?? ""), uom: String(it.stock_uom ?? "Nos"), rate: l.rate || rate || null } : l)));
    } catch { /* keep the code */ }
  };

  const build = (): Doc => {
    const items: Line[] = [
      ...cats.filter((c) => c.expense_account || Number(c.amount)).map((c) => ({ item_name: c.description || "Expense", description: c.description || "", qty: 1, rate: Number(c.amount ?? 0), amount: Number(c.amount ?? 0), expense_account: c.expense_account, uom: "Nos", ...(cfg.dueField === "schedule_date" ? { schedule_date: doc?.schedule_date } : {}) })),
      ...lines.filter((l) => l.item_code || l.description || Number(l.rate)).map((l) => {
        const { _cat, ...rest } = l; void _cat;
        return { ...rest, item_name: l.item_name || l.description || l.item_code || "Item", qty: Number(l.qty ?? 1), rate: Number(l.rate ?? 0), amount: lineAmt(l), uom: l.uom || "Nos", ...(cfg.dueField === "schedule_date" ? { schedule_date: doc?.schedule_date } : {}) };
      }),
    ];
    const out: Doc = { ...doc, items };
    for (const k of ["name", "docstatus", "creation", "modified", "owner", "tenant_id", "custom_fields", "idx", "modified_by", "status", "outstanding_amount", "grand_total", "rounded_total", "net_total", "total", "base_grand_total", "in_words"]) delete out[k];
    if (companyName && !out.company) out.company = companyName;
    out.additional_discount_percentage = discPct || null;
    out.apply_discount_on = discPct ? "Net Total" : out.apply_discount_on;
    out.taxes = taxAccount ? [{ charge_type: "On Net Total", account_head: taxAccount, rate: taxRate, description: `Sales tax ${taxRate}%`, ...(cfg.sales ? {} : { category: "Total", add_deduct_tax: "Add" }) }] : [];
    if (kind === "receipt") out.payments = [{ mode_of_payment: String(doc?.mode_of_payment || "Cash"), amount: total, account: doc?.cash_bank_account || undefined }];
    if (cfg.paid) out.paid_amount = total;
    if (cfg.party === "party_name") out.customer_name = party?.customer_name ?? out.party_name;
    return out;
  };

  const validate = () => {
    if (!doc?.[cfg.party] && kind !== "expense") return `Choose a ${cfg.partyLabel.toLowerCase()}`;
    if (![...lines, ...cats].some((l) => lineAmt(l) > 0)) return "Add at least one line with an amount";
    if (cfg.lineMode === "split" && cats.some((c) => Number(c.amount) && !c.expense_account)) return "Choose a category for every expense line";
    if (cfg.paid && !cfg.sales && !doc?.cash_bank_account) return "Choose the payment account";
    return null;
  };

  const save = async (post: boolean, after: "stay" | "close" | "new" = "stay") => {
    const v = validate();
    if (v) { setErr(v); return; }
    setErr(null); setBusy(post ? "post" : "save");
    try {
      const body = { ...build(), ...(post ? { _submit: true } : {}) };
      const r = name
        ? await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, { method: "PATCH", json: body })
        : await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}`, { method: "POST", json: body });
      toast(`${cfg.title} ${r.doc.name} ${post ? "saved and posted" : "saved as draft"}`);
      invalidate(`/api/doc/${encodeURIComponent(doctype)}`); invalidate("/api/overview");
      if (after === "close") router.push(cfg.listHref);
      else if (after === "new") { router.push(`${docHref(doctype)}/new?kind=${kind}`); router.refresh(); }
      else if (!name) router.replace(`${docHref(doctype, String(r.doc.name))}?kind=${kind}`);
      else { const rr = await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`); setDoc(rr.doc); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  const voidIt = async () => {
    if (!name || !confirm(`Void ${cfg.title.toLowerCase()} ${name}? Its ledger entries will be reversed.`)) return;
    try {
      await api(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}/cancel`, { method: "POST" });
      toast("Voided"); invalidate(`/api/doc/${encodeURIComponent(doctype)}`);
      const r = await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`); setDoc(r.doc);
    } catch (e) { setErr((e as Error).message); }
  };
  const del = async () => {
    if (!name || !confirm(`Delete draft ${name}?`)) return;
    try { await api(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, { method: "DELETE" }); invalidate(`/api/doc/${encodeURIComponent(doctype)}`); router.push(cfg.listHref); } catch (e) { setErr((e as Error).message); }
  };

  if (loadErr) return <div className="page"><ErrorBox error={loadErr} /></div>;
  if (!doc) return <div className="page"><Loading rows={8} /></div>;
  const addr = party ? [party.customer_name ?? party.supplier_name, party.email_id, party.mobile_no, party.primary_address].filter(Boolean).map(String) : [];

  return (
    <div className="txn-page">
      <div className="txn-top">
        <h1>{cfg.title} {name && <span className="muted" style={{ fontWeight: 400 }}>{name}</span>} {name && <Pill s={docStatus(doc)} />}</h1>
        <div className="row-flex" style={{ gap: 6 }}>
          <Link className="btn ghost sm" href={`${docHref(doctype, name ?? undefined)}${name ? "" : "/new"}?desk=1`}>Full form</Link>
          <Link className="icon-btn" href={cfg.listHref} aria-label="Close"><X size={20} /></Link>
        </div>
      </div>
      <div className="txn-body">
        {err && <div className="alert error" role="alert" style={{ maxWidth: 1100, margin: "0 auto 14px" }}>{err}</div>}
        {ds === 2 && <div className="alert warn" style={{ maxWidth: 1100, margin: "0 auto 14px" }}>This {cfg.title.toLowerCase()} was voided. Its ledger entries were reversed.</div>}
        <div className="txn-sheet">
          <div className={`txn-head ${cfg.sales ? "" : "plain"}`}>
            <div>
              {companyName && cfg.sales && <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 18 }}>Business info: {companyName}</div>}
              <div className="field" style={{ maxWidth: 360 }}>
                <label htmlFor="txn-party">{cfg.partyLabel}</label>
                <LinkControl id="txn-party" f={fakeField(cfg.party, cfg.partyDoctype)} doctype={cfg.partyDoctype} value={doc[cfg.party]} readOnly={ro} onChange={(v) => set(cfg.party, v)} placeholder={`Add ${cfg.partyLabel.toLowerCase()}`} />
              </div>
              {addr.length > 0 && <div className="small muted" style={{ marginTop: 10, lineHeight: 1.6 }}>{addr.map((a, i) => <div key={i}>{a}</div>)}</div>}
              {cfg.paid && !cfg.sales && (
                <div className="row-flex" style={{ gap: 14, marginTop: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
                  <div className="field" style={{ width: 300 }}>
                    <label htmlFor="txn-bank">Payment account</label>
                    <LinkControl id="txn-bank" f={fakeField("cash_bank_account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={doc.cash_bank_account} readOnly={ro} onChange={(v) => set("cash_bank_account", v)} placeholder="Checking, cash or credit card" />
                  </div>
                </div>
              )}
              {kind === "receipt" && (
                <div className="row-flex" style={{ gap: 14, marginTop: 16, flexWrap: "wrap" }}>
                  <div className="field" style={{ width: 220 }}><label>Payment method</label><LinkControl f={fakeField("mode_of_payment", "Mode of Payment")} doctype="Mode of Payment" value={doc.mode_of_payment} readOnly={ro} onChange={(v) => set("mode_of_payment", v)} placeholder="Cash, check, card" /></div>
                  <div className="field" style={{ width: 260 }}><label>Deposit to</label><LinkControl f={fakeField("cash_bank_account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={doc.cash_bank_account} readOnly={ro} onChange={(v) => set("cash_bank_account", v)} placeholder="Undeposited funds" /></div>
                </div>
              )}
            </div>
            <div>
              <div style={{ textAlign: "right", marginBottom: 18 }}>
                <div className="small muted">{cfg.paid ? "Amount" : kind === "estimate" || kind === "po" ? "Total" : "Balance due"}</div>
                <div style={{ fontSize: 30, fontWeight: 700 }}>{money(cfg.paid || kind === "estimate" || kind === "po" ? total : balance)}</div>
              </div>
              <div className="txn-meta">
                <label>{cfg.numberLabel}</label><input className="input" value={name ?? "Assigned on save"} readOnly />
                {cfg.refField && <><label htmlFor="txn-ref">{cfg.refLabel}</label><input id="txn-ref" className="input" value={String(doc[cfg.refField] ?? "")} readOnly={ro} onChange={(e) => set(cfg.refField!, e.target.value)} /></>}
                {cfg.dueField === "due_date" && <><label htmlFor="txn-terms">Terms</label>
                  <select id="txn-terms" className="select" value={terms} disabled={ro} onChange={(e) => { setTerms(e.target.value); const t = TERMS.find(([n]) => n === e.target.value); if (t) set("due_date", addDays(String(doc[cfg.dateField] ?? today()), t[1])); }}>
                    {TERMS.map(([n]) => <option key={n}>{n}</option>)}
                  </select></>}
                <label htmlFor="txn-date">{cfg.paid ? "Payment date" : `${cfg.title} date`}</label>
                <input id="txn-date" type="date" className="input" value={String(doc[cfg.dateField] ?? "").slice(0, 10)} readOnly={ro} onChange={(e) => setDate(e.target.value)} />
                {cfg.dueField && <><label htmlFor="txn-due">{cfg.dueLabel}</label><input id="txn-due" type="date" className="input" value={String(doc[cfg.dueField] ?? "").slice(0, 10)} readOnly={ro} onChange={(e) => set(cfg.dueField!, e.target.value)} /></>}
                {cfg.paid && !cfg.sales && kind !== "check" && <><label>Payment method</label><LinkControl f={fakeField("mode_of_payment", "Mode of Payment")} doctype="Mode of Payment" value={doc.mode_of_payment} readOnly={ro} onChange={(v) => set("mode_of_payment", v)} placeholder="Method" /></>}
              </div>
            </div>
          </div>

          {cfg.lineMode === "split" && (
            <div className="txn-lines">
              <h3>Category details</h3>
              <LineGrid rows={cats} setRows={setCats} ro={ro} cat sales={cfg.sales} />
            </div>
          )}
          <div className="txn-lines" style={cfg.lineMode === "split" ? { paddingTop: 0 } : undefined}>
            <h3>{cfg.lineMode === "split" ? "Item details" : "Product or service"}</h3>
            <LineGrid rows={lines} setRows={setLines} ro={ro} sales={cfg.sales} onPick={pickItem} />
          </div>

          <div className="txn-foot">
            <div className="stack">
              {cfg.sales && <div className="field"><label htmlFor="txn-terms-text">{kind === "estimate" ? "Note to customer" : "Note to customer"}</label><textarea id="txn-terms-text" className="textarea" rows={3} placeholder="Thank you for your business." value={String(doc.terms ?? "")} readOnly={ro} onChange={(e) => set("terms", e.target.value)} /></div>}
              <div className="field"><label htmlFor="txn-memo">{cfg.sales ? "Memo on statement (hidden)" : "Memo"}</label><textarea id="txn-memo" className="textarea" rows={3} placeholder={cfg.sales ? "This memo will not show up on your invoice, but will appear on the statement." : ""} value={String(doc.remarks ?? "")} readOnly={ro} onChange={(e) => set("remarks", e.target.value)} /></div>
            </div>
            <div className="totals">
              <div className="row"><span>Subtotal</span><span>{money(subtotal)}</span></div>
              <div className="row">
                <span className="row-flex" style={{ gap: 6 }}>Discount
                  <input aria-label="Discount percent" className="input num" style={{ width: 70, height: 30 }} type="number" min={0} max={100} value={discPct || ""} placeholder="0" readOnly={ro} onChange={(e) => setDiscPct(Number(e.target.value))} />%
                </span>
                <span>{discount ? `−${money(discount)}` : money(0)}</span>
              </div>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <span style={{ flex: 1 }}>
                  <div>{cfg.sales ? "Sales tax" : "Tax"}</div>
                  {!ro && (
                    <div className="row-flex" style={{ gap: 6, marginTop: 6 }}>
                      <div style={{ flex: 1, minWidth: 150 }}><LinkControl f={fakeField("account_head", "Account")} doctype="Account" linkFilters={{ account_type: "Tax", is_group: "0" }} value={taxAccount} onChange={(v) => setTaxAccount(v ? String(v) : null)} placeholder="Tax account" /></div>
                      <input aria-label="Tax rate percent" className="input num" style={{ width: 70 }} type="number" step="0.001" value={taxRate || ""} placeholder="%" onChange={(e) => setTaxRate(Number(e.target.value))} />
                    </div>
                  )}
                  {ro && taxAccount && <div className="small muted">{taxAccount} · {taxRate}%</div>}
                </span>
                <span>{money(tax)}</span>
              </div>
              <div className="row grand"><span>{cfg.title} total</span><span>{money(total)}</span></div>
              {ds === 1 && !cfg.paid && kind !== "estimate" && kind !== "po" && <div className="row due"><span>Balance due</span><span>{money(balance)}</span></div>}
            </div>
          </div>
        </div>
      </div>
      <div className="action-bar">
        <div className="row-flex" style={{ gap: 8 }}>
          <Link className="btn" href={cfg.listHref}>Cancel</Link>
          {name && ds === 0 && <button className="btn ghost" style={{ color: "var(--red)" }} onClick={del}><Trash2 size={15} /> Delete</button>}
        </div>
        <div className="mid">
          {name && <Link className="link-btn" href={`/app/print/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`} target="_blank"><Printer size={15} style={{ verticalAlign: -2 }} /> Print or download</Link>}
          {name && <button className="link-btn" onClick={() => { router.push(`${docHref(doctype)}/new?kind=${kind}&from_doctype=${encodeURIComponent(doctype)}&from_name=${encodeURIComponent(name)}`); }}><Copy size={15} style={{ verticalAlign: -2 }} /> Copy</button>}
          {name && ds === 1 && <button className="link-btn" style={{ color: "var(--red)" }} onClick={voidIt}><Ban size={15} style={{ verticalAlign: -2 }} /> Void</button>}
        </div>
        <div className="row-flex" style={{ gap: 8 }}>
          {ds === 1 && kind === "invoice" && Number(doc.outstanding_amount) > 0 && <Link className="btn primary" href={`/app/payment-entry/new?kind=receive&party=${encodeURIComponent(String(doc.customer))}&invoice=${encodeURIComponent(name!)}`}><HandCoins size={16} /> Receive payment</Link>}
          {ds === 1 && kind === "bill" && Number(doc.outstanding_amount) > 0 && <Link className="btn primary" href={`/app/pay-bills?supplier=${encodeURIComponent(String(doc.supplier))}`}><HandCoins size={16} /> Pay bill</Link>}
          {ds === 1 && kind === "estimate" && <Link className="btn primary" href={`/app/sales-invoice/new?kind=invoice&from_doctype=Quotation&from_name=${encodeURIComponent(name!)}`}>Convert to invoice</Link>}
          {ds === 1 && kind === "po" && <Link className="btn primary" href={`/app/purchase-invoice/new?kind=bill&from_doctype=Purchase%20Order&from_name=${encodeURIComponent(name!)}`}>Copy to bill</Link>}
          {ds === 0 && (
            <>
              <button className="btn" disabled={!!busy} onClick={() => save(false)}>{busy === "save" ? "Saving…" : "Save draft"}</button>
              <div className="btn-split">
                <button className="btn primary" disabled={!!busy} onClick={() => save(true, "stay")}>{busy === "post" ? "Posting…" : kind === "estimate" || kind === "po" ? "Save and finalize" : "Save and post"}</button>
                <Menu label={<ChevronDown size={16} />} className="btn primary" align="right">
                  {(close) => (
                    <>
                      <button className="menu-item" onClick={() => { close(); save(true, "new"); }}>Save and new</button>
                      <button className="menu-item" onClick={() => { close(); save(true, "close"); }}>Save and close</button>
                    </>
                  )}
                </Menu>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function LineGrid({ rows, setRows, ro, cat, sales, onPick }: { rows: Line[]; setRows: (f: (r: Line[]) => Line[]) => void; ro: boolean; cat?: boolean; sales: boolean; onPick?: (i: number, code: string | null) => void }) {
  const up = (i: number, p: Partial<Line>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const add = () => setRows((rs) => [...rs, cat ? { _cat: true, qty: 1 } : { qty: 1 }]);
  return (
    <>
      <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className="grid-tbl">
          <thead>
            <tr>
              <th style={{ width: 24 }} /><th className="c" style={{ width: 30 }}>#</th>
              {cat ? <><th style={{ width: "34%" }}>Category</th><th>Description</th><th className="r" style={{ width: 160 }}>Amount</th></> : (
                <><th style={{ width: "26%" }}>Product/service</th><th>Description</th><th className="r" style={{ width: 90 }}>Qty</th><th className="r" style={{ width: 130 }}>Rate</th><th className="r" style={{ width: 130 }}>Amount</th>{!sales && <th style={{ width: 200 }}>Expense account</th>}</>
              )}
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted small" style={{ padding: 14 }}>No lines</td></tr>}
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ paddingTop: 12, color: "var(--faint)" }}><GripVertical size={14} /></td>
                <td className="idx">{i + 1}</td>
                {cat ? (
                  <>
                    <td><LinkControl f={fakeField("expense_account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={r.expense_account} readOnly={ro} onChange={(v) => up(i, { expense_account: v ? String(v) : null })} placeholder="Choose a category" /></td>
                    <td><input className="input" aria-label="Description" value={r.description ?? ""} readOnly={ro} onChange={(e) => up(i, { description: e.target.value })} /></td>
                    <td><CurrencyInput cls="input" value={r.amount} readOnly={ro} onChange={(c) => up(i, { amount: c })} /></td>
                  </>
                ) : (
                  <>
                    <td><LinkControl f={fakeField("item_code", "Item")} doctype="Item" value={r.item_code} readOnly={ro} onChange={(v) => onPick?.(i, v ? String(v) : null)} placeholder="Product or service" /></td>
                    <td><input className="input" aria-label="Description" value={r.description ?? ""} readOnly={ro} onChange={(e) => up(i, { description: e.target.value })} /></td>
                    <td><input className="input num" aria-label="Quantity" type="number" value={r.qty ?? ""} readOnly={ro} onChange={(e) => up(i, { qty: e.target.value === "" ? 0 : Number(e.target.value) })} /></td>
                    <td><CurrencyInput cls="input" value={r.rate} readOnly={ro} onChange={(c) => up(i, { rate: c })} /></td>
                    <td className="r" style={{ paddingTop: 12, fontVariantNumeric: "tabular-nums" }}>{money(lineAmt(r))}</td>
                    {!sales && <td><LinkControl f={fakeField("expense_account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={r.expense_account} readOnly={ro} onChange={(v) => up(i, { expense_account: v ? String(v) : null })} placeholder="Default" /></td>}
                  </>
                )}
                <td className="act">{!ro && <button type="button" className="icon-btn" aria-label={`Delete line ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!ro && (
        <div className="row-flex" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn sm" onClick={add}><Plus size={14} /> {cat ? "Add line" : "Add product or service"}</button>
          {rows.length > 0 && <button type="button" className="btn sm" onClick={() => setRows(() => [])}>Clear all lines</button>}
        </div>
      )}
    </>
  );
}
