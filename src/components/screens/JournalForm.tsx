"use client";
// JournalForm — Bank Deposits.html, Transfer and Journal entry on the Frappe
// Journal Entry DocType (Journal Entry Account child rows).
//   deposit  → voucher_type "Bank Entry": lines credit income/AR/etc, one
//              balancing debit to the deposit account
//   transfer → voucher_type "Contra Entry": credit From, debit To
//   journal  → voucher_type "Journal Entry": free debit/credit grid
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { X, Plus, Trash2, ChevronDown, Printer, Ban } from "lucide-react";
import { api, money, today, useToast, invalidate, Pill, docStatus, Loading, ErrorBox, Menu, useApi } from "@/components/ui";
import { LinkControl, CurrencyInput, Doc } from "@/components/desk/controls";
import { fakeField } from "./TxnForm";
import { docHref } from "@/nav";

type Kind = "deposit" | "transfer" | "journal";
type Line = { account?: string | null; debit?: number; credit?: number; party_type?: string | null; party?: string | null; user_remark?: string; mode?: string; ref?: string };
const enc = encodeURIComponent;
const VT: Record<Kind, string> = { deposit: "Bank Entry", transfer: "Contra Entry", journal: "Journal Entry" };
const TITLE: Record<Kind, string> = { deposit: "Bank deposit", transfer: "Transfer", journal: "Journal entry" };

export default function JournalForm({ name, kind: kindProp }: { doctype?: string; name: string | null; kind?: string | null }) {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [bank, setBank] = useState<string>("");
  const [xfer, setXfer] = useState<{ from: string; to: string; amount: number }>({ from: "", to: "", amount: 0 });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const me = useApi<{ companies: { name: string }[] }>("/api/me");
  const banks = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Account&f_account_type=Bank&f_is_group=0&limit=50");
  const cash = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Account&f_account_type=Cash&f_is_group=0&limit=50");
  const cards = useApi<{ rows: { name: string }[] }>("/api/lookup?doctype=Account&f_account_type=Credit%20Card&f_is_group=0&limit=50");
  const bankAccts = [...(banks.data?.rows ?? []), ...(cash.data?.rows ?? []), ...(cards.data?.rows ?? [])].map((r) => r.name);

  let kind: Kind = (["deposit", "transfer", "journal"].includes(String(kindProp ?? sp.get("kind"))) ? (kindProp ?? sp.get("kind")) : "journal") as Kind;
  if (doc?.voucher_type === "Bank Entry") kind = "deposit"; else if (doc?.voucher_type === "Contra Entry") kind = "transfer"; else if (doc && doc.voucher_type) kind = "journal";
  const ro = !!doc && Number(doc.docstatus ?? 0) !== 0;

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        if (name) {
          const r = await api<{ doc: Doc; children: Record<string, Doc[]> }>(`/api/doc/journal-entry/${enc(name)}`);
          if (off) return;
          setDoc(r.doc);
          const rows = (r.children.accounts ?? []).map((a) => ({ account: a.account as string, debit: Number(a.debit_in_account_currency ?? a.debit ?? 0), credit: Number(a.credit_in_account_currency ?? a.credit ?? 0), party_type: a.party_type as string, party: a.party as string, user_remark: (a.user_remark as string) ?? "" }));
          if (r.doc.voucher_type === "Bank Entry") {
            const b = rows.find((x) => x.debit > 0);
            setBank(b?.account ?? ""); setLines(rows.filter((x) => x !== b).map((x) => ({ ...x, credit: x.credit })));
          } else if (r.doc.voucher_type === "Contra Entry") {
            setXfer({ from: rows.find((x) => x.credit > 0)?.account ?? "", to: rows.find((x) => x.debit > 0)?.account ?? "", amount: rows.find((x) => x.debit > 0)?.debit ?? 0 });
          } else setLines(rows);
        } else {
          setDoc({ posting_date: today(), user_remark: "", cheque_no: "" });
          setLines(kind === "journal" ? [{}, {}] : [{}]);
        }
      } catch (e) { setErr((e as Error).message); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  useEffect(() => { if (!name && !bank && bankAccts[0]) setBank(bankAccts[0]); }, [bankAccts.length, bank, name, bankAccts]);

  if (!doc) return <div className="page">{err ? <ErrorBox error={err} /> : <Loading rows={8} />}</div>;
  const set = (k: string, v: unknown) => setDoc((d) => ({ ...d!, [k]: v }));
  const up = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const depositTotal = lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const dr = lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const cr = lines.reduce((s, l) => s + Number(l.credit || 0), 0);

  const build = (): Doc[] | string => {
    if (kind === "deposit") {
      if (!bank) return "Choose the account to deposit to.";
      const ls = lines.filter((l) => l.account && Number(l.credit) > 0);
      if (!ls.length) return "Add at least one line with an account and amount.";
      return [...ls.map((l) => ({ account: l.account, debit_in_account_currency: 0, credit_in_account_currency: l.credit, party_type: l.party ? l.party_type || "Customer" : null, party: l.party || null, user_remark: [l.user_remark, l.mode, l.ref].filter(Boolean).join(" · ") })),
        { account: bank, debit_in_account_currency: depositTotal, credit_in_account_currency: 0, user_remark: doc.user_remark ?? "" }];
    }
    if (kind === "transfer") {
      if (!xfer.from || !xfer.to) return "Choose both the transfer from and transfer to accounts.";
      if (xfer.from === xfer.to) return "From and to must be different accounts.";
      if (xfer.amount <= 0) return "Enter a transfer amount.";
      return [{ account: xfer.from, debit_in_account_currency: 0, credit_in_account_currency: xfer.amount }, { account: xfer.to, debit_in_account_currency: xfer.amount, credit_in_account_currency: 0 }];
    }
    const ls = lines.filter((l) => l.account && (Number(l.debit) > 0 || Number(l.credit) > 0));
    if (ls.length < 2) return "A journal entry needs at least two lines.";
    if (dr !== cr) return `Debits (${money(dr)}) and credits (${money(cr)}) must balance.`;
    return ls.map((l) => ({ account: l.account, debit_in_account_currency: l.debit || 0, credit_in_account_currency: l.credit || 0, party_type: l.party ? l.party_type : null, party: l.party || null, user_remark: l.user_remark ?? "" }));
  };

  const save = async (post: boolean, after: "stay" | "close" | "new" = "stay") => {
    setErr(null);
    const accounts = build();
    if (typeof accounts === "string") return setErr(accounts);
    setBusy(true);
    try {
      const total = accounts.reduce((s, a) => s + Number(a.debit_in_account_currency || 0), 0);
      const body: Doc = { ...doc, company: doc.company ?? me.data?.companies?.[0]?.name, voucher_type: VT[kind], accounts, total_debit: total, total_credit: total, _submit: post ? 1 : 0 };
      const r = name ? await api<{ doc: Doc }>(`/api/doc/journal-entry/${enc(name)}`, { method: "PATCH", json: body }) : await api<{ doc: Doc }>(`/api/doc/journal-entry`, { method: "POST", json: body });
      invalidate("/api/"); toast(`${TITLE[kind]} ${r.doc.name} ${post ? "posted" : "saved as draft"}`);
      if (after === "close") router.push("/app/banking");
      else if (after === "new") router.push(`/app/journal-entry/new?kind=${kind}&r=${Date.now()}`);
      else if (!name) router.replace(docHref("Journal Entry", String(r.doc.name)));
      else setDoc(r.doc);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const voidIt = async () => {
    if (!name || !confirm("Void this entry? Its ledger lines will be reversed.")) return;
    try { const r = await api<{ doc: Doc }>(`/api/doc/journal-entry/${enc(name)}/cancel`, { method: "POST" }); setDoc(r.doc); invalidate("/api/"); toast("Voided"); } catch (e) { setErr((e as Error).message); }
  };

  const acct = (v: unknown, on: (v: string | null) => void, ph = "Choose an account") => <LinkControl f={fakeField("account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={v} readOnly={ro} onChange={(x) => on(x ? String(x) : null)} placeholder={ph} />;
  const bankSelect = (id: string, v: string, on: (v: string) => void) => (
    <select id={id} className="select" value={v} disabled={ro} onChange={(e) => on(e.target.value)}>
      <option value="">Choose an account</option>
      {v && !bankAccts.includes(v) && <option>{v}</option>}
      {bankAccts.map((a) => <option key={a}>{a}</option>)}
    </select>
  );
  const big = kind === "deposit" ? depositTotal : kind === "transfer" ? xfer.amount : dr;

  return (
    <div className="txn-page">
      <div className="txn-top">
        <h1>{TITLE[kind]}{name && <span className="small muted" style={{ fontWeight: 400 }}>{name}</span>}{name && <Pill s={docStatus(doc)} />}</h1>
        <Link className="icon-btn" href="/app/banking" aria-label="Close"><X size={18} /></Link>
      </div>
      <div className="txn-body">
        <div className="txn-sheet" style={{ maxWidth: 1180 }}>
          <div className="txn-head plain">
            <div className="grid c2" style={{ maxWidth: 620 }}>
              {kind === "deposit" && <div><label className="label" htmlFor="je-bank">Account</label>{bankSelect("je-bank", bank, setBank)}</div>}
              {kind === "transfer" && <>
                <div><label className="label" htmlFor="je-from">Transfer funds from</label>{bankSelect("je-from", xfer.from, (v) => setXfer({ ...xfer, from: v }))}</div>
                <div><label className="label" htmlFor="je-to">Transfer funds to</label>{bankSelect("je-to", xfer.to, (v) => setXfer({ ...xfer, to: v }))}</div>
              </>}
              <div><label className="label" htmlFor="je-date">{kind === "journal" ? "Journal date" : "Date"}</label><input id="je-date" type="date" className="input" value={String(doc.posting_date ?? "")} readOnly={ro} onChange={(e) => set("posting_date", e.target.value)} /></div>
              {kind === "journal" && <div><label className="label" htmlFor="je-no">Reference no.</label><input id="je-no" className="input" value={String(doc.cheque_no ?? "")} readOnly={ro} onChange={(e) => set("cheque_no", e.target.value)} /></div>}
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="small muted" style={{ textTransform: "uppercase", fontWeight: 600 }}>{kind === "deposit" ? "Total" : kind === "transfer" ? "Amount" : "Total debits"}</div>
              <div style={{ fontSize: 34, fontWeight: 600 }}>{money(big)}</div>
            </div>
          </div>
          <ErrorBox error={err} />
          {kind === "transfer" ? (
            <div className="txn-lines"><div style={{ maxWidth: 300 }}><label className="label" htmlFor="je-amt">Transfer amount</label><CurrencyInput id="je-amt" value={xfer.amount} readOnly={ro} onChange={(c) => setXfer({ ...xfer, amount: c ?? 0 })} /></div></div>
          ) : (
            <div className="txn-lines">
              <h3>{kind === "deposit" ? "Add funds to this deposit" : "Lines"}</h3>
              <div className="table-wrap">
                <table className="tbl grid-tbl">
                  <thead><tr><th style={{ width: 32 }}>#</th>{kind === "deposit" ? <><th>Received from</th><th>Account</th><th>Description</th><th>Payment method</th><th>Ref no.</th><th className="r" style={{ width: 150 }}>Amount</th></> : <><th>Account</th><th className="r" style={{ width: 150 }}>Debits</th><th className="r" style={{ width: 150 }}>Credits</th><th>Description</th><th>Name</th></>}<th style={{ width: 36 }} /></tr></thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <td className="muted">{i + 1}</td>
                        {kind === "deposit" ? <>
                          <td><LinkControl f={fakeField("party", "Customer")} doctype="Customer" value={l.party} readOnly={ro} onChange={(v) => up(i, { party: v ? String(v) : null, party_type: "Customer" })} placeholder="Customer" /></td>
                          <td>{acct(l.account, (v) => up(i, { account: v }), "Income or receivable")}</td>
                          <td><input className="input" value={l.user_remark ?? ""} readOnly={ro} onChange={(e) => up(i, { user_remark: e.target.value })} aria-label="Description" /></td>
                          <td><input className="input" value={l.mode ?? ""} readOnly={ro} onChange={(e) => up(i, { mode: e.target.value })} aria-label="Payment method" /></td>
                          <td><input className="input" value={l.ref ?? ""} readOnly={ro} onChange={(e) => up(i, { ref: e.target.value })} aria-label="Reference" /></td>
                          <td><CurrencyInput value={l.credit ?? null} readOnly={ro} onChange={(c) => up(i, { credit: c ?? 0 })} placeholder="0.00" /></td>
                        </> : <>
                          <td>{acct(l.account, (v) => up(i, { account: v }))}</td>
                          <td><CurrencyInput value={l.debit || null} readOnly={ro} onChange={(c) => up(i, { debit: c ?? 0, credit: c ? 0 : l.credit })} placeholder="" /></td>
                          <td><CurrencyInput value={l.credit || null} readOnly={ro} onChange={(c) => up(i, { credit: c ?? 0, debit: c ? 0 : l.debit })} placeholder="" /></td>
                          <td><input className="input" value={l.user_remark ?? ""} readOnly={ro} onChange={(e) => up(i, { user_remark: e.target.value })} aria-label="Description" /></td>
                          <td className="row-flex" style={{ gap: 4 }}>
                            <select className="select" style={{ width: 110 }} value={l.party_type ?? "Customer"} disabled={ro} onChange={(e) => up(i, { party_type: e.target.value, party: null })} aria-label="Party type"><option>Customer</option><option>Supplier</option><option>Employee</option></select>
                            <div style={{ flex: 1 }}><LinkControl f={fakeField("party", l.party_type ?? "Customer")} doctype={l.party_type ?? "Customer"} value={l.party} readOnly={ro} onChange={(v) => up(i, { party: v ? String(v) : null, party_type: l.party_type ?? "Customer" })} placeholder="Name" /></div>
                          </td>
                        </>}
                        <td>{!ro && <button className="icon-btn" aria-label={`Delete line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}</td>
                      </tr>
                    ))}
                  </tbody>
                  {kind === "journal" && <tfoot><tr><td /><td className="r">Total</td><td className="r">{money(dr)}</td><td className="r">{money(cr)}</td><td colSpan={3}>{dr !== cr && <span className="small" style={{ color: "var(--red)" }}>Out of balance by {money(Math.abs(dr - cr))}</span>}</td></tr></tfoot>}
                </table>
              </div>
              {!ro && <div className="row-flex" style={{ gap: 8, marginTop: 10 }}><button className="btn sm" onClick={() => setLines((ls) => [...ls, {}])}><Plus size={14} /> Add lines</button><button className="btn sm ghost" onClick={() => setLines([{}])}>Clear all lines</button></div>}
            </div>
          )}
          <div className="txn-foot">
            <div><label className="label" htmlFor="je-memo">Memo</label><textarea id="je-memo" className="textarea" rows={3} value={String(doc.user_remark ?? "")} readOnly={ro} onChange={(e) => set("user_remark", e.target.value)} /></div>
            {kind === "deposit" && <div className="totals"><div className="row grand"><span>Total</span><span>{money(depositTotal)}</span></div></div>}
          </div>
        </div>
      </div>
      <div className="action-bar">
        <Link className="btn" href="/app/banking">Cancel</Link>
        <div className="mid">
          {name && <Link className="btn ghost" href={`/app/print/journal-entry/${enc(name)}`}><Printer size={15} /> Print</Link>}
          {name && Number(doc.docstatus) === 1 && <button className="btn ghost" onClick={voidIt}><Ban size={15} /> Void</button>}
        </div>
        <div className="row-flex" style={{ gap: 8 }}>
          {!ro && <button className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button>}
          {!ro && <div className="row-flex" style={{ gap: 0 }}>
            <button className="btn primary" disabled={busy} onClick={() => save(true, "close")} style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}>{busy ? "Posting…" : "Save and close"}</button>
            <Menu label={<ChevronDown size={15} />} className="btn primary" align="right">
              {(close) => <><button className="menu-item" onClick={() => { close(); save(true, "new"); }}>Save and new</button><button className="menu-item" onClick={() => { close(); save(true, "stay"); }}>Save</button></>}
            </Menu>
          </div>}
          {ro && <Link className="btn primary" href={`/app/journal-entry/new?kind=${kind}`}>New {TITLE[kind].toLowerCase()}</Link>}
        </div>
      </div>
    </div>
  );
}
