"use client";
// PaymentForm — receive payment.html (customer) and pay bills (vendor) on
// the Frappe Payment Entry DocType. Choose the party, tick the open
// invoices / bills it settles (Payment Entry Reference rows with
// allocated_amount), pick the deposit / payment account, then Record
// (draft) or "Record and close" (submit → GL + outstanding reduced).
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { X, ChevronDown, Printer, Ban } from "lucide-react";
import { api, money, today, fmtDate, useToast, invalidate, Pill, docStatus, Loading, ErrorBox, Menu, useApi } from "@/components/ui";
import { LinkControl, CurrencyInput, Doc } from "@/components/desk/controls";
import { fakeField } from "./TxnForm";
import { docHref } from "@/nav";
import FormView from "@/components/desk/FormView";

type Open = { name: string; posting_date: string; due_date: string | null; grand_total: number; outstanding_amount: number; bill_no?: string };
type Ref = { reference_doctype: string; reference_name: string; allocated_amount: number; outstanding_amount?: number; total_amount?: number; due_date?: string | null };
const enc = encodeURIComponent;

export default function PaymentForm({ name, kind: kindProp }: { doctype?: string; name: string | null; kind?: string | null }) {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [refs, setRefs] = useState<Ref[]>([]);
  const [open, setOpen] = useState<Open[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [findNo, setFindNo] = useState<string | null>(null);
  const me = useApi<{ companies: { name: string }[] }>("/api/me");
  const banks = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Account&f_account_type=Bank&f_is_group=0&limit=50");
  const cash = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Account&f_account_type=Cash&f_is_group=0&limit=50");
  const modes = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Mode%20of%20Payment&limit=50");

  const receive = doc ? doc.payment_type !== "Pay" : (kindProp ?? sp.get("kind")) !== "pay";
  const partyType = receive ? "Customer" : "Supplier";
  const invDt = receive ? "Sales Invoice" : "Purchase Invoice";
  const ro = !!doc && Number(doc.docstatus ?? 0) !== 0;
  const accounts = [...(banks.data?.rows ?? []), ...(cash.data?.rows ?? [])].map((r) => r.name);

  // Load existing payment or seed a new one.
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        if (name) {
          const r = await api<{ doc: Doc; children: Record<string, Ref[]> }>(`/api/doc/payment-entry/${enc(name)}`);
          if (off) return;
          setDoc(r.doc); setRefs(r.children.references ?? []);
        } else {
          setDoc({ payment_type: receive ? "Receive" : "Pay", party_type: receive ? "Customer" : "Supplier", party: sp.get("party") ?? sp.get("supplier") ?? sp.get("customer") ?? null, posting_date: today(), paid_amount: 0, mode_of_payment: null, reference_no: "", remarks: "" });
        }
      } catch (e) { setLoadErr((e as Error).message); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  // Default company + deposit account.
  useEffect(() => {
    if (!doc || ro) return;
    const co = me.data?.companies?.[0]?.name;
    if (co && !doc.company) setDoc((d) => ({ ...d!, company: co }));
    const acct = receive ? "paid_to" : "paid_from";
    if (!doc[acct] && accounts[0]) setDoc((d) => ({ ...d!, [acct]: accounts[0] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!doc, doc?.company, me.data, accounts.length]);

  // Open invoices / bills for the chosen party.
  const party = doc?.party ? String(doc.party) : "";
  useEffect(() => {
    if (!party || ro) { setOpen([]); return; }
    let off = false;
    api<{ rows: Open[] }>(`/api/doc/${enc(invDt)}?${receive ? "customer" : "supplier"}=${enc(party)}&docstatus=1&limit=200&sort=posting_date&dir=asc`).then((r) => {
      if (off) return;
      const rows = r.rows.filter((x) => Number(x.outstanding_amount) > 0);
      setOpen(rows);
      const pre = sp.get("invoice") ?? sp.get("bill");
      if (!name) {
        const pick = pre ? rows.filter((x) => x.name === pre) : [];
        setRefs(pick.map((x) => toRef(x, invDt, Number(x.outstanding_amount))));
        if (pick.length) setDoc((d) => ({ ...d!, paid_amount: pick.reduce((s, x) => s + Number(x.outstanding_amount), 0) }));
      }
    }).catch((e) => setErr((e as Error).message));
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party, receive]);

  const allocated = refs.reduce((s, r) => s + Number(r.allocated_amount || 0), 0);
  const amount = Number(doc?.paid_amount ?? 0);
  const unapplied = amount - allocated;
  const balance = open.reduce((s, o) => s + Number(o.outstanding_amount), 0);
  const overdue = useMemo(() => open.filter((o) => o.due_date && o.due_date < today()).length, [open]);

  if (loadErr) return <div className="page"><ErrorBox error={loadErr} /></div>;
  if (!doc) return <div className="page"><Loading rows={8} /></div>;
  if (doc.payment_type === "Internal Transfer") return <FormView doctype="Payment Entry" name={name} />;
  const set = (k: string, v: unknown) => setDoc((d) => ({ ...d!, [k]: v }));

  const toggle = (o: Open, on: boolean) => {
    const next = on ? [...refs, toRef(o, invDt, Number(o.outstanding_amount))] : refs.filter((r) => r.reference_name !== o.name);
    setRefs(next);
    set("paid_amount", next.reduce((s, r) => s + Number(r.allocated_amount || 0), 0));
  };
  const setAlloc = (o: Open, cents: number) => {
    const v = Math.min(Math.max(cents, 0), Number(o.outstanding_amount));
    const next = refs.some((r) => r.reference_name === o.name) ? refs.map((r) => r.reference_name === o.name ? { ...r, allocated_amount: v } : r) : [...refs, toRef(o, invDt, v)];
    const clean = next.filter((r) => r.allocated_amount > 0);
    setRefs(clean);
    set("paid_amount", clean.reduce((s, r) => s + Number(r.allocated_amount || 0), 0));
  };
  // Typing an amount auto-applies it oldest-first, as QuickBooks does.
  const setAmount = (cents: number) => {
    let left = cents;
    const next: Ref[] = [];
    for (const o of open) { if (left <= 0) break; const a = Math.min(left, Number(o.outstanding_amount)); next.push(toRef(o, invDt, a)); left -= a; }
    setRefs(next); set("paid_amount", cents);
  };

  const save = async (post: boolean, after: "stay" | "close" | "new" = "stay") => {
    setErr(null);
    if (!doc.party) return setErr(`Choose a ${receive ? "customer" : "vendor"}.`);
    if (amount <= 0) return setErr("Enter an amount greater than zero.");
    if (unapplied < 0) return setErr("Applied amounts exceed the payment amount.");
    if (!(receive ? doc.paid_to : doc.paid_from)) return setErr(receive ? "Choose a Deposit to account." : "Choose a Payment account.");
    setBusy(true);
    try {
      const body: Doc = { ...doc, payment_type: receive ? "Receive" : "Pay", party_type: partyType, received_amount: amount, references: refs, total_allocated_amount: allocated, unallocated_amount: unapplied, _submit: post ? 1 : 0 };
      const r = name ? await api<{ doc: Doc }>(`/api/doc/payment-entry/${enc(name)}`, { method: "PATCH", json: body }) : await api<{ doc: Doc }>(`/api/doc/payment-entry`, { method: "POST", json: body });
      invalidate("/api/"); toast(`Payment ${r.doc.name} ${post ? "recorded" : "saved as draft"}`);
      if (after === "close") router.push(receive ? "/app/invoices" : "/app/bills");
      else if (after === "new") router.push(`/app/payment-entry/new?kind=${receive ? "receive" : "pay"}&r=${Date.now()}`);
      else if (!name) router.replace(docHref("Payment Entry", String(r.doc.name)));
      else { setDoc(r.doc); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const voidIt = async () => {
    if (!name || !confirm("Void this payment? The invoices it paid will be reopened.")) return;
    try { const r = await api<{ doc: Doc }>(`/api/doc/payment-entry/${enc(name)}/cancel`, { method: "POST" }); setDoc(r.doc); invalidate("/api/"); toast("Payment voided"); } catch (e) { setErr((e as Error).message); }
  };
  const findByNo = async () => {
    const no = (findNo ?? "").trim();
    if (!no) return;
    try {
      const r = await api<{ doc: Doc }>(`/api/doc/${enc(invDt)}/${enc(no)}`);
      set("party", r.doc[receive ? "customer" : "supplier"]); setFindNo(null);
    } catch { setErr(`${receive ? "Invoice" : "Bill"} ${no} not found`); }
  };

  const title = receive ? "Receive payment" : "Pay bills";
  const rows: Open[] = ro ? refs.map((r) => ({ name: r.reference_name, posting_date: "", due_date: r.due_date ?? null, grand_total: Number(r.total_amount ?? 0), outstanding_amount: Number(r.outstanding_amount ?? 0) })) : open;

  return (
    <div className="txn-page">
      <div className="txn-top">
        <h1>{title}{name && <span className="small muted" style={{ fontWeight: 400 }}>{name}</span>}{name && <Pill s={docStatus(doc)} />}</h1>
        <Link className="icon-btn" href={receive ? "/app/invoices" : "/app/bills"} aria-label="Close"><X size={18} /></Link>
      </div>
      <div className="txn-body">
        <div className="txn-sheet" style={{ maxWidth: 1180 }}>
          <div className="txn-head plain">
            <div>
              <label className="label" htmlFor="pay-party">{receive ? "Customer" : "Vendor"}</label>
              <div className="row-flex" style={{ gap: 8, alignItems: "stretch", maxWidth: 520 }}>
                <div style={{ flex: 1 }}><LinkControl id="pay-party" f={fakeField("party", partyType)} doctype={partyType} value={doc.party} readOnly={ro} onChange={(v) => { set("party", v); setRefs([]); set("paid_amount", 0); }} placeholder={`Choose a ${receive ? "customer" : "vendor"}`} /></div>
                {!ro && (findNo === null ? <button className="btn" onClick={() => setFindNo("")}>Find by {receive ? "invoice" : "bill"} no.</button> : <><input className="input" style={{ width: 170 }} autoFocus value={findNo} onChange={(e) => setFindNo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && findByNo()} placeholder={receive ? "ACC-SINV-…" : "ACC-PINV-…"} aria-label="Document number" /><button className="btn" onClick={findByNo}>Find</button></>)}
              </div>
              {party && <div className="small muted" style={{ marginTop: 8 }}>{receive ? "Customer" : "Vendor"} balance {money(balance)}{overdue ? ` · ${overdue} overdue` : ""}</div>}
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="small muted" style={{ textTransform: "uppercase", fontWeight: 600 }}>{receive ? "Amount received" : "Total payment"}</div>
              <div style={{ fontSize: 34, fontWeight: 600 }}>{money(amount)}</div>
            </div>
          </div>
          <ErrorBox error={err} />
          <div className="grid c2" style={{ padding: "20px 32px", gridTemplateColumns: "1.6fr 1fr" }}>
            <section className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 14 }}>{receive ? "Record payment" : "Payment details"}</h3>
              <div className="grid c2">
                <div><label className="label" htmlFor="pay-date">Payment date</label><input id="pay-date" type="date" className="input" value={String(doc.posting_date ?? "")} readOnly={ro} onChange={(e) => set("posting_date", e.target.value)} /></div>
                <div><label className="label" htmlFor="pay-ref">{receive ? "Reference no." : "Check / ref no."}</label><input id="pay-ref" className="input" value={String(doc.reference_no ?? "")} readOnly={ro} onChange={(e) => set("reference_no", e.target.value)} /></div>
                <div><label className="label" htmlFor="pay-mode">Payment method</label>
                  <select id="pay-mode" className="select" value={String(doc.mode_of_payment ?? "")} disabled={ro} onChange={(e) => set("mode_of_payment", e.target.value || null)}>
                    <option value="">Select method</option>{(modes.data?.rows ?? []).map((m) => <option key={m.name}>{m.name}</option>)}
                  </select></div>
                <div><label className="label" htmlFor="pay-acct">{receive ? "Deposit to" : "Payment account"}</label>
                  <select id="pay-acct" className="select" value={String((receive ? doc.paid_to : doc.paid_from) ?? "")} disabled={ro} onChange={(e) => set(receive ? "paid_to" : "paid_from", e.target.value)}>
                    {!accounts.includes(String((receive ? doc.paid_to : doc.paid_from) ?? "")) && <option value={String((receive ? doc.paid_to : doc.paid_from) ?? "")}>{String((receive ? doc.paid_to : doc.paid_from) ?? "Choose account")}</option>}
                    {accounts.map((a) => <option key={a}>{a}</option>)}
                  </select></div>
              </div>
            </section>
            <section className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 14 }}>Amount</h3>
              <label className="label" htmlFor="pay-amt">{receive ? "Amount received" : "Amount paid"}</label>
              <CurrencyInput id="pay-amt" value={amount} readOnly={ro} onChange={(c) => setAmount(c ?? 0)} />
              <div className="totals" style={{ marginTop: 12 }}>
                <div className="row"><span>Amount to apply</span><span>{money(allocated)}</span></div>
                <div className="row"><span>Amount to credit</span><span>{money(Math.max(unapplied, 0))}</span></div>
              </div>
            </section>
          </div>
          <div className="txn-lines">
            <h3>Outstanding transactions</h3>
            {!party ? <div className="small muted">Choose a {receive ? "customer" : "vendor"} to see open {receive ? "invoices" : "bills"}.</div> : rows.length === 0 ? <div className="small muted">No open {receive ? "invoices" : "bills"} — the full amount will be recorded as a credit.</div> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th style={{ width: 36 }}>{!ro && <input type="checkbox" aria-label="Select all" checked={refs.length === rows.length && rows.length > 0} onChange={(e) => { const nx = e.target.checked ? rows.map((o) => toRef(o, invDt, Number(o.outstanding_amount))) : []; setRefs(nx); set("paid_amount", nx.reduce((s, r) => s + r.allocated_amount, 0)); }} />}</th><th>Description</th><th>Due date</th><th className="r">Original amount</th><th className="r">Open balance</th><th className="r" style={{ width: 170 }}>Payment</th></tr></thead>
                  <tbody>
                    {rows.map((o) => {
                      const ref = refs.find((r) => r.reference_name === o.name);
                      return (
                        <tr key={o.name}>
                          <td>{!ro && <input type="checkbox" aria-label={`Apply to ${o.name}`} checked={!!ref} onChange={(e) => toggle(o, e.target.checked)} />}</td>
                          <td><Link href={docHref(invDt, o.name)}>{receive ? "Invoice" : "Bill"} # {o.name}</Link>{o.posting_date && <span className="small muted"> ({fmtDate(o.posting_date)})</span>}</td>
                          <td>{fmtDate(o.due_date)}{o.due_date && o.due_date < today() && !ro && <span className="small" style={{ color: "var(--red)" }}> overdue</span>}</td>
                          <td className="r">{money(o.grand_total)}</td><td className="r">{money(o.outstanding_amount)}</td>
                          <td className="r">{ro ? money(ref?.allocated_amount) : <CurrencyInput value={ref?.allocated_amount ?? null} onChange={(c) => setAlloc(o, c ?? 0)} placeholder="0.00" />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="txn-foot">
            <div><label className="label" htmlFor="pay-memo">Memo</label><textarea id="pay-memo" className="textarea" rows={3} value={String(doc.remarks ?? "")} readOnly={ro} onChange={(e) => set("remarks", e.target.value)} /></div>
            <div />
          </div>
        </div>
      </div>
      <div className="action-bar">
        <Link className="btn" href={receive ? "/app/invoices" : "/app/bills"}>Cancel</Link>
        <div className="mid">
          {name && <Link className="btn ghost" href={`/app/print/payment-entry/${enc(name)}`}><Printer size={15} /> Print</Link>}
          {name && Number(doc.docstatus) === 1 && <button className="btn ghost" onClick={voidIt}><Ban size={15} /> Void</button>}
        </div>
        <div className="row-flex" style={{ gap: 8 }}>
          {!ro && <button className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button>}
          {!ro && <div className="split-btn row-flex" style={{ gap: 0 }}>
            <button className="btn primary" disabled={busy} onClick={() => save(true, "close")} style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}>{busy ? "Recording…" : "Record and close"}</button>
            <Menu label={<ChevronDown size={15} />} className="btn primary" align="right">
              {(close) => <>
                <button className="menu-item" onClick={() => { close(); save(true, "new"); }}>Record and new</button>
                <button className="menu-item" onClick={() => { close(); save(true, "stay"); }}>Record</button>
              </>}
            </Menu>
          </div>}
          {ro && <Link className="btn primary" href={`/app/payment-entry/new?kind=${receive ? "receive" : "pay"}`}>New payment</Link>}
        </div>
      </div>
    </div>
  );
}

function toRef(o: Open, dt: string, alloc: number): Ref {
  return { reference_doctype: dt, reference_name: o.name, allocated_amount: alloc, outstanding_amount: Number(o.outstanding_amount), total_amount: Number(o.grand_total), due_date: o.due_date };
}
