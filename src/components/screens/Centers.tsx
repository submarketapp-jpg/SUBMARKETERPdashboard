"use client";
// QuickBooks "centers" — vendors.html, customer landing.html, Expenses.html,
// bills.html, recipts view.html: breadcrumb, title, split action buttons,
// the colored money bar (click a segment to filter), search, a table with
// a per-row action menu. Backed by /api/centers/:kind.
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { Search, Plus, ChevronDown, Printer, Download } from "lucide-react";
import { useApi, money, fmtDate, Pill, Loading, Empty, Menu, ErrorBox } from "@/components/ui";
import { docHref } from "@/nav";

type Row = Record<string, unknown>;
type Seg = { key: string; cls: string; amount: number; label: string };
type Col = { label: string; right?: boolean; render: (r: Row) => ReactNode; csv?: (r: Row) => unknown };
type Act = { label: string; href: (r: Row) => string };

function Center({ crumbs, title, kind, actions, bar, cols, rowHref, rowActs, emptyText, newHref, newLabel, extraParams, toolbar }: {
  crumbs: [string, string][]; title: string; kind: string; actions: ReactNode; bar: (b: Record<string, number>) => Seg[]; cols: Col[];
  rowHref: (r: Row) => string; rowActs: (r: Row) => Act[]; emptyText: string; newHref: string; newLabel: string; extraParams?: string; toolbar?: ReactNode;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const seg = params.get("seg") ?? params.get("status") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [dq, setDq] = useState(q);
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error, loading } = useApi<{ bar: Record<string, number>; rows: Row[]; total?: number }>(`/api/centers/${kind}?seg=${encodeURIComponent(seg === "unpaid" ? "open" : seg)}&q=${encodeURIComponent(dq)}${extraParams ?? ""}`);
  const setSeg = (s: string) => {
    const p = new URLSearchParams(params.toString());
    p.delete("status");
    if (!s || s === seg) p.delete("seg"); else p.set("seg", s);
    router.replace(`${pathname}?${p}`);
  };
  const exportCsv = () => {
    const rows = data?.rows ?? [];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(c.csv ? c.csv(r) : "")).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${title}.csv`;
    a.click();
  };
  const rows = data?.rows ?? [];
  return (
    <div className="page wide">
      <div className="crumbs">{crumbs.map(([l, h], i) => <span key={i}>{i > 0 && "/ "}<Link href={h}>{l}</Link></span>)}</div>
      <div className="page-head">
        <h1>{title}</h1>
        <div className="head-actions">{actions}</div>
      </div>
      {data && (
        <div className="money-bar" role="group" aria-label="Filter by status">
          {bar(data.bar).map((s) => (
            <button key={s.key} className={s.cls} aria-pressed={seg === s.key || (seg === "unpaid" && s.key === "open")} onClick={() => setSeg(s.key)}>
              <span className="v">{money(s.amount)}</span><span className="l">{s.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="list-toolbar">
        <div className="search"><Search size={15} className="icon" /><input className="input" aria-label={`Search ${title}`} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {toolbar}
        {seg && <button className="btn ghost sm" onClick={() => setSeg("")}>Clear filter</button>}
        <span className="spacer" />
        <button className="icon-btn" aria-label="Print list" title="Print" onClick={() => window.print()}><Printer size={17} /></button>
        <button className="icon-btn" aria-label="Export to CSV" title="Export" onClick={exportCsv}><Download size={17} /></button>
      </div>
      <ErrorBox error={error} />
      <div className="table-wrap">
        {loading && !data ? <Loading rows={6} /> : rows.length === 0 ? (
          <Empty title={`No ${title.toLowerCase()} ${seg || dq ? "match" : "yet"}`} text={seg || dq ? "Try a different filter or search." : emptyText} action={<Link className="btn primary" href={newHref}><Plus size={15} /> {newLabel}</Link>} />
        ) : (
          <table className="tbl">
            <thead><tr>{cols.map((c) => <th key={c.label} className={c.right ? "r" : ""}>{c.label}</th>)}<th className="r">Action</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const acts = rowActs(r);
                return (
                  <tr key={String(r.name)} className="clickable" onClick={() => router.push(rowHref(r))}>
                    {cols.map((c) => <td key={c.label} className={c.right ? "r" : ""}>{c.render(r)}</td>)}
                    <td className="r" onClick={(e) => e.stopPropagation()} style={{ whiteSpace: "nowrap" }}>
                      {acts[0] && <Link href={acts[0].href(r)} style={{ fontWeight: 600 }}>{acts[0].label}</Link>}
                      {acts.length > 1 && (
                        <Menu label={<ChevronDown size={15} />} className="icon-btn" align="right">
                          {(close) => acts.slice(1).map((a) => <Link key={a.label} className="menu-item" href={a.href(r)} onClick={close}>{a.label}</Link>)}
                        </Menu>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {data?.total !== undefined && <div className="pager">{rows.length} of {data.total}</div>}
    </div>
  );
}

const n = (v: unknown) => Number(v ?? 0);
const enc = encodeURIComponent;
const statusOf = (r: Row) => {
  if (n(r.docstatus) === 0) return "Draft";
  if (n(r.docstatus) === 2) return "Voided";
  if (r.outstanding_amount !== undefined && n(r.outstanding_amount) === 0) return "Paid";
  if (r.due_date && String(r.due_date) < new Date().toISOString().slice(0, 10)) return "Overdue";
  return String(r.status || "Open");
};

export function CustomersCenter() {
  return (
    <Center kind="customers" title="Customers" crumbs={[["Sales & Get Paid", "/app/invoices"], ["Customers", "/app/customers"]]}
      actions={<>
        <Menu label={<>New transaction <ChevronDown size={15} /></>} align="right">
          {(close) => <>
            {[["Invoice", "/app/sales-invoice/new"], ["Receive payment", "/app/payment-entry/new?kind=receive"], ["Estimate", "/app/quotation/new"], ["Sales receipt", "/app/sales-invoice/new?kind=receipt"], ["Credit memo", "/app/sales-invoice/new?kind=credit&is_return=1"]].map(([l, h]) => <Link key={l} className="menu-item" href={h} onClick={close}>{l}</Link>)}
          </>}
        </Menu>
        <Link className="btn primary" href="/app/customer/new"><Plus size={16} /> New customer</Link>
      </>}
      bar={(b) => [
        { key: "estimates", cls: "og2", amount: b.estimates_amt, label: `${b.estimates} estimates` },
        { key: "overdue", cls: "ob", amount: b.overdue, label: `${b.overdue_n} overdue invoices` },
        { key: "open", cls: "og", amount: b.open, label: `${b.open_n} open invoices` },
        { key: "paid", cls: "gr", amount: b.paid, label: `${b.paid_n} paid last 30 days` },
      ]}
      cols={[
        { label: "Customer", render: (r) => <><Link href={`/app/customers/${enc(String(r.name))}`} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>{String(r.customer_name || r.name)}</Link><div className="small muted">{String(r.customer_type ?? "")}</div></>, csv: (r) => r.customer_name },
        { label: "Phone", render: (r) => String(r.mobile_no ?? ""), csv: (r) => r.mobile_no },
        { label: "Email", render: (r) => String(r.email_id ?? ""), csv: (r) => r.email_id },
        { label: "Open balance", right: true, render: (r) => <span style={{ color: n(r.overdue) ? "var(--orange)" : undefined }}>{money(r.balance)}</span>, csv: (r) => n(r.balance) / 100 },
      ]}
      rowHref={(r) => `/app/customers/${enc(String(r.name))}`}
      rowActs={(r) => n(r.balance) > 0
        ? [{ label: "Receive payment", href: (x) => `/app/payment-entry/new?kind=receive&party=${enc(String(x.name))}` }, { label: "Create invoice", href: (x) => `/app/sales-invoice/new?customer=${enc(String(x.name))}` }, { label: "Create estimate", href: (x) => `/app/quotation/new?party_name=${enc(String(x.name))}` }, { label: "Create sales receipt", href: (x) => `/app/sales-invoice/new?kind=receipt&customer=${enc(String(x.name))}` }]
        : [{ label: "Create invoice", href: (x) => `/app/sales-invoice/new?customer=${enc(String(x.name))}` }, { label: "Create estimate", href: (x) => `/app/quotation/new?party_name=${enc(String(x.name))}` }, { label: "Create sales receipt", href: (x) => `/app/sales-invoice/new?kind=receipt&customer=${enc(String(x.name))}` }, { label: "Edit customer", href: (x) => docHref("Customer", String(x.name)) }]}
      emptyText="Add the people and companies you sell to: buyers, tenants, borrowers." newHref="/app/customer/new" newLabel="New customer" />
  );
}

export function VendorsCenter() {
  return (
    <Center kind="vendors" title="Vendors" crumbs={[["Expenses & Pay Bills", "/app/expenses"], ["Vendors", "/app/vendors"]]}
      actions={<>
        <Link className="btn" href="/app/pay-bills">Pay vendors</Link>
        <Link className="btn primary" href="/app/supplier/new"><Plus size={16} /> New vendor</Link>
      </>}
      bar={(b) => [
        { key: "overdue", cls: "ob", amount: b.overdue, label: `${b.overdue_n} overdue` },
        { key: "open", cls: "og", amount: b.open, label: `${b.open_n} open bills` },
        { key: "paid", cls: "gd", amount: b.paid, label: `${b.paid_n} paid last 30 days` },
      ]}
      cols={[
        { label: "Vendor", render: (r) => <Link href={docHref("Supplier", String(r.name))} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>{String(r.supplier_name || r.name)}</Link>, csv: (r) => r.supplier_name },
        { label: "Type", render: (r) => String(r.supplier_type ?? ""), csv: (r) => r.supplier_type },
        { label: "Phone", render: (r) => String(r.mobile_no ?? ""), csv: (r) => r.mobile_no },
        { label: "Email", render: (r) => String(r.email_id ?? ""), csv: (r) => r.email_id },
        { label: "Open balance", right: true, render: (r) => money(r.balance), csv: (r) => n(r.balance) / 100 },
      ]}
      rowHref={(r) => docHref("Supplier", String(r.name))}
      rowActs={(r) => [
        ...(n(r.balance) > 0 ? [{ label: "Make payment", href: (x: Row) => `/app/pay-bills?supplier=${enc(String(x.name))}` }] : []),
        { label: "Create bill", href: (x) => `/app/purchase-invoice/new?supplier=${enc(String(x.name))}` },
        { label: "Create expense", href: (x) => `/app/purchase-invoice/new?kind=expense&supplier=${enc(String(x.name))}` },
        { label: "Write check", href: (x) => `/app/purchase-invoice/new?kind=check&supplier=${enc(String(x.name))}` },
        { label: "Create purchase order", href: (x) => `/app/purchase-order/new?supplier=${enc(String(x.name))}` },
      ]}
      emptyText="Add the contractors, suppliers, title companies and lenders you pay." newHref="/app/supplier/new" newLabel="New vendor" />
  );
}

export function InvoicesCenter({ receipts }: { receipts?: boolean }) {
  return (
    <Center kind={receipts ? "receipts" : "invoices"} title={receipts ? "Sales receipts" : "Invoices"} crumbs={[["Sales & Get Paid", "/app/invoices"], [receipts ? "Sales receipts" : "Invoices", receipts ? "/app/receipts" : "/app/invoices"]]}
      actions={<>
        {!receipts && <Link className="btn" href="/app/payment-entry/new?kind=receive">Receive payment</Link>}
        <Link className="btn primary" href={receipts ? "/app/sales-invoice/new?kind=receipt" : "/app/sales-invoice/new"}><Plus size={16} /> {receipts ? "New sales receipt" : "Create invoice"}</Link>
      </>}
      bar={(b) => receipts ? [
        { key: "paid", cls: "gr", amount: b.paid, label: `${b.paid_n} receipts last 30 days` },
        { key: "draft", cls: "og", amount: b.draft, label: `${b.draft_n} drafts` },
      ] : [
        { key: "overdue", cls: "ob", amount: b.overdue, label: `${b.overdue_n} overdue` },
        { key: "notdue", cls: "og", amount: b.notdue, label: `${b.notdue_n} not due yet` },
        { key: "paid", cls: "gr", amount: b.paid, label: `${b.paid_n} paid last 30 days` },
        { key: "draft", cls: "og2", amount: b.draft, label: `${b.draft_n} drafts` },
      ]}
      cols={[
        { label: "Date", render: (r) => fmtDate(r.posting_date), csv: (r) => r.posting_date },
        { label: "No.", render: (r) => String(r.name), csv: (r) => r.name },
        { label: "Customer", render: (r) => String(r.customer_name || r.customer || ""), csv: (r) => r.customer_name },
        ...(receipts ? [] : [{ label: "Due date", render: (r: Row) => fmtDate(r.due_date), csv: (r: Row) => r.due_date }]),
        { label: "Amount", right: true, render: (r) => money(r.grand_total), csv: (r) => n(r.grand_total) / 100 },
        ...(receipts ? [] : [{ label: "Balance", right: true, render: (r: Row) => money(r.outstanding_amount), csv: (r: Row) => n(r.outstanding_amount) / 100 }]),
        { label: "Status", render: (r) => <Pill s={statusOf(r)} />, csv: statusOf },
      ]}
      rowHref={(r) => docHref("Sales Invoice", String(r.name))}
      rowActs={(r) => [
        ...(n(r.docstatus) === 1 && n(r.outstanding_amount) > 0 ? [{ label: "Receive payment", href: (x: Row) => `/app/payment-entry/new?kind=receive&party=${enc(String(x.customer))}&invoice=${enc(String(x.name))}` }] : [{ label: n(r.docstatus) === 0 ? "Edit" : "View", href: (x: Row) => docHref("Sales Invoice", String(x.name)) }]),
        { label: "Print", href: (x) => `/app/print/Sales%20Invoice/${enc(String(x.name))}` },
        { label: "Duplicate", href: (x) => `/app/sales-invoice/new?kind=${receipts ? "receipt" : "invoice"}&from_doctype=Sales%20Invoice&from_name=${enc(String(x.name))}` },
      ]}
      emptyText={receipts ? "Record sales paid on the spot." : "Bill customers and track what they owe."} newHref={receipts ? "/app/sales-invoice/new?kind=receipt" : "/app/sales-invoice/new"} newLabel={receipts ? "New sales receipt" : "Create invoice"} />
  );
}

export function EstimatesCenter() {
  return (
    <Center kind="estimates" title="Estimates" crumbs={[["Sales & Get Paid", "/app/invoices"], ["Estimates", "/app/estimates"]]}
      actions={<Link className="btn primary" href="/app/quotation/new"><Plus size={16} /> Create estimate</Link>}
      bar={(b) => [
        { key: "draft", cls: "og2", amount: b.draft, label: `${b.draft_n} drafts` },
        { key: "open", cls: "og", amount: b.open, label: `${b.open_n} pending` },
        { key: "won", cls: "gr", amount: b.won, label: `${b.won_n} accepted` },
      ]}
      cols={[
        { label: "Date", render: (r) => fmtDate(r.transaction_date), csv: (r) => r.transaction_date },
        { label: "No.", render: (r) => String(r.name), csv: (r) => r.name },
        { label: "Customer", render: (r) => String(r.customer_name || r.party_name || ""), csv: (r) => r.customer_name },
        { label: "Expires", render: (r) => fmtDate(r.valid_till), csv: (r) => r.valid_till },
        { label: "Amount", right: true, render: (r) => money(r.grand_total), csv: (r) => n(r.grand_total) / 100 },
        { label: "Status", render: (r) => <Pill s={n(r.docstatus) === 0 ? "Draft" : String(r.status || "Open")} />, csv: (r) => r.status },
      ]}
      rowHref={(r) => docHref("Quotation", String(r.name))}
      rowActs={(r) => [
        ...(n(r.docstatus) === 1 ? [{ label: "Convert to invoice", href: (x: Row) => `/app/sales-invoice/new?from_doctype=Quotation&from_name=${enc(String(x.name))}` }] : [{ label: "Edit", href: (x: Row) => docHref("Quotation", String(x.name)) }]),
        { label: "Print", href: (x) => `/app/print/Quotation/${enc(String(x.name))}` },
      ]}
      emptyText="Send offers and repair estimates, then convert them to invoices." newHref="/app/quotation/new" newLabel="Create estimate" />
  );
}

export function BillsCenter() {
  return (
    <Center kind="bills" title="Bills" crumbs={[["Expenses & Pay Bills", "/app/expenses"], ["Bills", "/app/bills"]]}
      actions={<><Link className="btn" href="/app/pay-bills">Pay bills</Link><Link className="btn primary" href="/app/purchase-invoice/new"><Plus size={16} /> Add bill</Link></>}
      bar={(b) => [
        { key: "overdue", cls: "ob", amount: b.overdue, label: `${b.overdue_n} overdue` },
        { key: "open", cls: "og", amount: b.open, label: `${b.open_n} unpaid` },
        { key: "paid", cls: "gd", amount: b.paid, label: `${b.paid_n} paid last 30 days` },
      ]}
      cols={[
        { label: "Vendor", render: (r) => <b>{String(r.supplier_name || r.supplier || "")}</b>, csv: (r) => r.supplier_name },
        { label: "Bill no.", render: (r) => String(r.bill_no || r.name), csv: (r) => r.bill_no },
        { label: "Bill date", render: (r) => fmtDate(r.posting_date), csv: (r) => r.posting_date },
        { label: "Due date", render: (r) => fmtDate(r.due_date), csv: (r) => r.due_date },
        { label: "Bill amount", right: true, render: (r) => money(r.grand_total), csv: (r) => n(r.grand_total) / 100 },
        { label: "Open balance", right: true, render: (r) => money(r.outstanding_amount), csv: (r) => n(r.outstanding_amount) / 100 },
        { label: "Status", render: (r) => <Pill s={statusOf(r)} />, csv: statusOf },
      ]}
      rowHref={(r) => docHref("Purchase Invoice", String(r.name))}
      rowActs={(r) => [
        ...(n(r.docstatus) === 1 && n(r.outstanding_amount) > 0 ? [{ label: "Schedule payment", href: (x: Row) => `/app/pay-bills?supplier=${enc(String(x.supplier))}` }] : [{ label: n(r.docstatus) === 0 ? "Edit" : "View", href: (x: Row) => docHref("Purchase Invoice", String(x.name)) }]),
        { label: "Duplicate", href: (x) => `/app/purchase-invoice/new?from_doctype=Purchase%20Invoice&from_name=${enc(String(x.name))}` },
      ]}
      emptyText="Track contractor invoices, utilities, insurance and taxes you owe." newHref="/app/purchase-invoice/new" newLabel="Add bill" />
  );
}

export function ExpensesCenter() {
  const params = useSearchParams();
  const router = useRouter();
  const type = params.get("type") ?? "";
  return (
    <Center kind="expenses" title="Expenses" crumbs={[["Expenses & Pay Bills", "/app/expenses"], ["Expenses", "/app/expenses"]]} extraParams={type ? `&type=${type}` : ""}
      toolbar={<select className="select" style={{ width: 170 }} aria-label="Type" value={type} onChange={(e) => router.replace(`/app/expenses${e.target.value ? `?type=${e.target.value}` : ""}`)}>
        <option value="">All transactions</option><option value="expense">Expenses</option><option value="check">Checks</option><option value="bill">Bills</option>
      </select>}
      actions={<>
        <Link className="btn" href="/app/pay-bills">Pay bills</Link>
        <div className="btn-split">
          <Link className="btn primary" href="/app/purchase-invoice/new?kind=expense"><Plus size={16} /> New transaction</Link>
          <Menu label={<ChevronDown size={16} />} className="btn primary" align="right">
            {(close) => <>{[["Expense", "/app/purchase-invoice/new?kind=expense"], ["Check", "/app/purchase-invoice/new?kind=check"], ["Bill", "/app/purchase-invoice/new"], ["Purchase order", "/app/purchase-order/new"], ["Expense claim", "/app/expense-claim/new"]].map(([l, h]) => <Link key={l} className="menu-item" href={h} onClick={close}>{l}</Link>)}</>}
          </Menu>
        </div>
      </>}
      bar={(b) => [
        { key: "overdue", cls: "ob", amount: b.overdue, label: `${b.overdue_n} overdue bills` },
        { key: "open", cls: "og", amount: b.open, label: `${b.open_n} open bills` },
        { key: "paid", cls: "gd", amount: b.spent_30, label: "Spent last 30 days" },
      ]}
      cols={[
        { label: "Date", render: (r) => fmtDate(r.posting_date), csv: (r) => r.posting_date },
        { label: "Type", render: (r) => (r.is_paid ? (r.mode_of_payment === "Check" ? "Check" : "Expense") : "Bill"), csv: (r) => (r.is_paid ? (r.mode_of_payment === "Check" ? "Check" : "Expense") : "Bill") },
        { label: "No.", render: (r) => String(r.bill_no || r.name), csv: (r) => r.bill_no || r.name },
        { label: "Payee", render: (r) => String(r.supplier_name || r.supplier || ""), csv: (r) => r.supplier_name },
        { label: "Category", render: (r) => <span className="small">{String(r.category || "").replace(/^\d+ - | - [A-Z0-9]+$/g, "")}</span>, csv: (r) => r.category },
        { label: "Total", right: true, render: (r) => money(r.grand_total), csv: (r) => n(r.grand_total) / 100 },
        { label: "Status", render: (r) => <Pill s={statusOf(r)} />, csv: statusOf },
      ]}
      rowHref={(r) => docHref("Purchase Invoice", String(r.name))}
      rowActs={() => [{ label: "View/Edit", href: (x) => docHref("Purchase Invoice", String(x.name)) }, { label: "Duplicate", href: (x) => `/app/purchase-invoice/new?kind=${x.is_paid ? (x.mode_of_payment === "Check" ? "check" : "expense") : "bill"}&from_doctype=Purchase%20Invoice&from_name=${enc(String(x.name))}` }, { label: "Print", href: (x) => `/app/print/Purchase%20Invoice/${enc(String(x.name))}` }]}
      emptyText="Record rehab costs, utilities, insurance and everything you spend." newHref="/app/purchase-invoice/new?kind=expense" newLabel="Record expense" />
  );
}
