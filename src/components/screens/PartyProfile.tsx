"use client";
// Customer / vendor profile — customer profile page.html: a left list of
// parties with search, a header card (avatar, contact info, financial
// summary), and tabs: Transaction list, Statement, Loans, Details (the Desk
// form for the Customer/Supplier DocType), Notes & activity.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronDown, Search, Plus, Mail, Phone, MapPin } from "lucide-react";
import { useApi, money, fmtDate, Pill, Loading, ErrorBox, Menu, initials, api, ago, Empty } from "@/components/ui";
import FormView from "@/components/desk/FormView";
import { docHref } from "@/nav";

type Row = Record<string, unknown>;
type Party = { type: "Customer" | "Supplier"; doc: Row; summary: Record<string, number>; txns: Row[]; loans: Row[]; loan_applications: Row[]; ledger: Row[] };
const enc = encodeURIComponent;

export default function PartyProfile({ kind, name }: { kind: "customer" | "vendor"; name: string }) {
  const isC = kind === "customer";
  const { data, error } = useApi<Party>(`/api/party/${kind}/${enc(name)}`);
  const list = useApi<{ rows: Row[] }>(`/api/centers/${isC ? "customers" : "vendors"}?limit=200`);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("txns");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const router = useRouter();
  const doctype = isC ? "Customer" : "Supplier";
  const title = data ? String((isC ? data.doc.customer_name : data.doc.supplier_name) || name) : name;
  const txns = useMemo(() => (data?.txns ?? []).filter((t) => (!type || t.type === type) && (!status || statusOf(t) === status)), [data, type, status]);
  const types = [...new Set((data?.txns ?? []).map((t) => String(t.type)))];
  const newTx: [string, string][] = isC
    ? [["Invoice", `/app/sales-invoice/new?customer=${enc(name)}`], ["Receive payment", `/app/payment-entry/new?kind=receive&party=${enc(name)}`], ["Estimate", `/app/quotation/new?party_name=${enc(name)}`], ["Sales receipt", `/app/sales-invoice/new?kind=receipt&customer=${enc(name)}`], ["Credit memo", `/app/sales-invoice/new?kind=credit&is_return=1&customer=${enc(name)}`], ["Loan application", `/app/loan-application/new?applicant_type=Customer&applicant=${enc(name)}`]]
    : [["Bill", `/app/purchase-invoice/new?supplier=${enc(name)}`], ["Expense", `/app/purchase-invoice/new?kind=expense&supplier=${enc(name)}`], ["Check", `/app/purchase-invoice/new?kind=check&supplier=${enc(name)}`], ["Purchase order", `/app/purchase-order/new?supplier=${enc(name)}`], ["Pay bills", `/app/pay-bills?supplier=${enc(name)}`]];

  return (
    <div className="profile">
      <aside className="profile-list" aria-label={isC ? "Customers" : "Vendors"}>
        <div className="row-flex" style={{ padding: "14px 14px 10px", justifyContent: "space-between" }}>
          <Link href={isC ? "/app/customers" : "/app/vendors"} style={{ fontWeight: 600 }}><ChevronLeft size={15} style={{ verticalAlign: -3 }} /> {isC ? "Customers" : "Vendors"}</Link>
          <Link className="icon-btn" href={`${docHref(doctype)}/new`} aria-label={`New ${isC ? "customer" : "vendor"}`}><Plus size={16} /></Link>
        </div>
        <div style={{ padding: "0 14px 10px", position: "relative" }}>
          <Search size={14} style={{ position: "absolute", left: 24, top: 11, color: "var(--muted)" }} />
          <input className="input" style={{ paddingLeft: 30 }} placeholder="Search by name or details" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="profile-items">
          {(list.data?.rows ?? []).filter((r) => !q || String(r.customer_name ?? r.supplier_name ?? r.name).toLowerCase().includes(q.toLowerCase())).map((r) => (
            <Link key={String(r.name)} href={`/app/${isC ? "customers" : "vendors"}/${enc(String(r.name))}`} className={`profile-item ${r.name === name ? "active" : ""}`} aria-current={r.name === name ? "page" : undefined}>
              <b>{String(r.customer_name ?? r.supplier_name ?? r.name)}</b>
              <span className="small">{money(r.balance)}</span>
            </Link>
          ))}
        </div>
      </aside>
      <div className="page wide" style={{ flex: 1, minWidth: 0 }}>
        <ErrorBox error={error} />
        {!data ? <Loading rows={8} /> : (
          <>
            <div className="row-flex" style={{ gap: 8, marginBottom: 14, justifyContent: "flex-end" }}>
              <Link className="btn" href={docHref(doctype, name)}>Edit</Link>
              <Menu label={<>New transaction <ChevronDown size={15} /></>} className="btn primary" align="right">
                {(close) => newTx.map(([l, h]) => <Link key={l} className="menu-item" href={h} onClick={close}>{l}</Link>)}
              </Menu>
            </div>
            <section className="card card-pad profile-head">
              <div className="row-flex" style={{ gap: 18, alignItems: "flex-start" }}>
                <div className="avatar" style={{ width: 72, height: 72, fontSize: 24, background: "#f1efeb", color: "var(--text-2)" }}>{initials(title)}</div>
                <div>
                  <h1 style={{ margin: 0, fontSize: 26, fontWeight: 500 }}>{title}</h1>
                  <div className="small muted">{String((isC ? data.doc.customer_type : data.doc.supplier_type) ?? "")} {String((isC ? data.doc.customer_group : data.doc.supplier_group) ?? "")}</div>
                </div>
              </div>
              <div className="profile-contact">
                <div><div className="small muted">Email</div>{data.doc.email_id ? <a href={`mailto:${data.doc.email_id}`}><Mail size={13} /> {String(data.doc.email_id)}</a> : <Link href={docHref(doctype, name)}>Add email</Link>}</div>
                <div><div className="small muted">Phone</div>{data.doc.mobile_no ? <a href={`tel:${data.doc.mobile_no}`}><Phone size={13} /> {String(data.doc.mobile_no)}</a> : <Link href={docHref(doctype, name)}>Add phone number</Link>}</div>
                <div style={{ gridColumn: "1 / -1" }}><div className="small muted">Billing address</div>{data.doc.primary_address ? <span><MapPin size={13} /> {String(data.doc.primary_address)}</span> : <Link href={`/app/address/new?address_title=${enc(title)}`}>Add billing address</Link>}</div>
              </div>
              <div className="fin-summary">
                <div style={{ fontWeight: 700, color: "var(--blue-dark)", marginBottom: 10 }}>Financial summary</div>
                <div className="small"><span className="dot" style={{ background: "var(--amber)" }} /> Open balance</div>
                <div style={{ fontSize: 22, marginBottom: 10 }}>{money(data.summary.open)}</div>
                <div className="small"><span className="dot" style={{ background: "var(--red)" }} /> Overdue payment</div>
                <div style={{ fontSize: 22 }}>{money(data.summary.overdue)}</div>
              </div>
            </section>
            <div className="tabs" role="tablist" style={{ marginTop: 22 }}>
              {[["txns", "Transaction list"], ["statement", "Statement"], ...(isC ? [["loans", "Loans"]] : []), ["details", isC ? "Customer details" : "Vendor details"], ["notes", "Notes & activity"]].map(([k, l]) => (
                <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>
            {tab === "txns" && (
              <>
                <div className="list-toolbar">
                  <select className="select" style={{ width: 200 }} aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}><option value="">All transactions</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
                  <select className="select" style={{ width: 160 }} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["Open", "Overdue", "Paid", "Draft", "Voided"].map((s) => <option key={s}>{s}</option>)}</select>
                </div>
                <div className="table-wrap">
                  {txns.length === 0 ? <Empty title="No transactions" text="Transactions for this contact appear here." /> : (
                    <table className="tbl">
                      <thead><tr><th>Date</th><th>Type</th><th>No.</th><th>Memo</th><th className="r">Amount</th><th className="r">Balance</th><th>Status</th><th className="r">Action</th></tr></thead>
                      <tbody>
                        {txns.map((t) => (
                          <tr key={`${t.doctype}${t.name}`} className="clickable" onClick={() => router.push(docHref(String(t.doctype), String(t.name)))}>
                            <td>{fmtDate(t.date)}</td><td>{String(t.type)}</td><td>{String(t.name)}</td><td className="small muted">{String(t.memo ?? "")}</td>
                            <td className="r">{money(t.amount)}</td><td className="r">{t.balance === null ? "" : money(t.balance)}</td><td><Pill s={statusOf(t)} /></td>
                            <td className="r" onClick={(e) => e.stopPropagation()}>
                              <Link href={docHref(String(t.doctype), String(t.name))}>View/Edit</Link>
                              {isC && t.type === "Invoice" && Number(t.balance) > 0 && Number(t.docstatus) === 1 && <> | <Link href={`/app/payment-entry/new?kind=receive&party=${enc(name)}&invoice=${enc(String(t.name))}`}>Receive payment</Link></>}
                              {!isC && t.type === "Bill" && Number(t.balance) > 0 && Number(t.docstatus) === 1 && <> | <Link href={`/app/pay-bills?supplier=${enc(name)}`}>Make payment</Link></>}
                              {t.type === "Estimate" && Number(t.docstatus) === 1 && <> | <Link href={`/app/sales-invoice/new?from_doctype=Quotation&from_name=${enc(String(t.name))}`}>Convert</Link></>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot><tr><td colSpan={4} className="r">Total</td><td className="r">{money(txns.filter((t) => Number(t.docstatus) === 1).reduce((s, t) => s + Number(t.amount ?? 0), 0))}</td><td className="r">{money(txns.filter((t) => Number(t.docstatus) === 1).reduce((s, t) => s + Number(t.balance ?? 0), 0))}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                  )}
                </div>
              </>
            )}
            {tab === "statement" && <Statement ledger={data.ledger} isC={isC} />}
            {tab === "loans" && (
              <div className="grid c2">
                <div className="card card-pad"><div className="card-head"><h3 className="card-title">Loans</h3><Link className="btn sm" href={`/app/loan/new?applicant_type=Customer&applicant=${enc(name)}`}>New loan</Link></div>
                  {data.loans.length === 0 ? <div className="small muted">No loans</div> : data.loans.map((l) => <Link key={String(l.name)} href={docHref("Loan", String(l.name))} className="row-flex" style={{ justifyContent: "space-between", padding: "6px 0" }}><span>{String(l.name)} · {String(l.loan_product ?? "")}</span><span>{money(l.loan_amount)} <Pill s={String(l.status ?? "")} /></span></Link>)}
                </div>
                <div className="card card-pad"><div className="card-head"><h3 className="card-title">Loan applications</h3><Link className="btn sm" href={`/app/apply-loan?applicant=${enc(name)}`}>Apply for loan</Link></div>
                  {data.loan_applications.length === 0 ? <div className="small muted">No applications</div> : data.loan_applications.map((l) => <Link key={String(l.name)} href={docHref("Loan Application", String(l.name))} className="row-flex" style={{ justifyContent: "space-between", padding: "6px 0" }}><span>{String(l.name)}</span><span>{money(l.loan_amount)} <Pill s={String(l.status ?? "")} /></span></Link>)}
                </div>
              </div>
            )}
            {tab === "details" && <div style={{ margin: "0 -28px" }}><FormView doctype={doctype} name={name} hideSidebar back={{ href: isC ? "/app/customers" : "/app/vendors", label: isC ? "Customers" : "Vendors" }} /></div>}
            {tab === "notes" && <Notes doctype={doctype} name={name} />}
          </>
        )}
      </div>
    </div>
  );
}

function statusOf(t: Row) {
  if (Number(t.docstatus) === 0) return "Draft";
  if (Number(t.docstatus) === 2) return "Voided";
  if (t.balance !== null && t.balance !== undefined && ["Invoice", "Bill"].includes(String(t.type))) {
    if (Number(t.balance) === 0) return "Paid";
    if (t.due_date && String(t.due_date) < new Date().toISOString().slice(0, 10)) return "Overdue";
    return "Open";
  }
  return String(t.status || (t.type === "Payment" || t.type === "Bill payment" ? "Closed" : "Open"));
}

function Statement({ ledger, isC }: { ledger: Row[]; isC: boolean }) {
  let bal = 0;
  return (
    <div className="table-wrap">
      {ledger.length === 0 ? <Empty title="No posted activity" text="Posted invoices, bills and payments appear on the statement." /> : (
        <table className="tbl">
          <thead><tr><th>Date</th><th>Transaction</th><th>No.</th><th className="r">{isC ? "Charges" : "Credits"}</th><th className="r">{isC ? "Payments" : "Debits"}</th><th className="r">Balance</th></tr></thead>
          <tbody>
            {ledger.map((l, i) => {
              const d = Number(l.debit ?? 0), c = Number(l.credit ?? 0);
              bal += isC ? d - c : c - d;
              return <tr key={i}><td>{fmtDate(l.posting_date)}</td><td>{String(l.voucher_type)}</td><td><Link href={docHref(String(l.voucher_type), String(l.voucher_no))}>{String(l.voucher_no)}</Link></td><td className="r">{money(isC ? d : c)}</td><td className="r">{money(isC ? c : d)}</td><td className="r"><b>{money(bal)}</b></td></tr>;
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Notes({ doctype, name }: { doctype: string; name: string }) {
  const { data, reload } = useApi<{ comments: { id: string; owner: string; content: string; created_at: string }[] }>(`/api/comments?doctype=${enc(doctype)}&name=${enc(name)}`);
  const [text, setText] = useState("");
  return (
    <div className="card card-pad" style={{ maxWidth: 760 }}>
      <textarea className="textarea" rows={3} placeholder="Add a note" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn primary sm" style={{ marginTop: 8 }} disabled={!text.trim()} onClick={async () => { await api("/api/comments", { method: "POST", json: { doctype, name, content: text } }); setText(""); reload(); }}>Save note</button>
      <ul className="timeline" style={{ marginTop: 16 }}>
        {(data?.comments ?? []).slice().reverse().map((c) => <li key={c.id}><b>{c.owner}</b><div>{c.content}</div><div className="when">{ago(c.created_at)}</div></li>)}
      </ul>
    </div>
  );
}
