// app/portal/sales/page.tsx — Sales: quotations, orders, invoices with live
// totals. Convert a submitted quotation; receive a payment against a
// submitted invoice (creates + submits a Payment Entry via the ledger).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, money } from "@/lib/client";

type Sales = {
  quotations: { name: string; party_name: string; quotation_to: string; status: string; grand_total: string; transaction_date: string; docstatus: number }[];
  orders: { name: string; customer: string; status: string; grand_total: string; docstatus: number }[];
  invoices: { name: string; customer: string; status: string; grand_total: string; paid_amount: string; outstanding_amount: string; posting_date: string; docstatus: number }[];
  totals: { billed_cents: number; collected_cents: number; outstanding_cents: number };
};

export default function PortalSalesPage() {
  const [data, setData] = useState<Sales | null>(null);
  const [accounts, setAccounts] = useState<{ name: string; account_name: string }[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [payInvoice, setPayInvoice] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payFrom, setPayFrom] = useState("");
  const [payTo, setPayTo] = useState("");

  const load = async () => {
    try {
      const s = await api<Sales>("/api/portal/sales");
      setData(s);
      const a = await api<{ accounts: { name: string; account_name: string }[] }>("/api/portal/accounts");
      setAccounts(a.accounts);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  useEffect(() => {
    api<Sales>("/api/portal/sales")
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    api<{ accounts: { name: string; account_name: string }[] }>("/api/portal/accounts")
      .then((a) => setAccounts(a.accounts))
      .catch(() => undefined);
  }, []);

  const convert = async (quotation: string) => {
    setError(""); setNotice("");
    try {
      const r = await api<{ salesOrder: { name: string }; salesInvoice: { name: string } }>("/api/portal/sales/convert", { method: "POST", body: JSON.stringify({ quotation }) });
      setNotice(`Converted ${quotation} → Sales Order ${r.salesOrder.name} + Sales Invoice ${r.salesInvoice.name} (draft).`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const receive = async () => {
    setError(""); setNotice("");
    try {
      const r = await api<{ invoice: { name: string; outstanding_amount: string } }>("/api/portal/sales/receive-payment", {
        method: "POST",
        body: JSON.stringify({ invoice: payInvoice, amount_cents: Math.round(Number(payAmount) * 100), paid_from: payFrom, paid_to: payTo }),
      });
      setNotice(`Payment received on ${r.invoice.name}. Outstanding now ${money(r.invoice.outstanding_amount)}.`);
      setPayInvoice(""); setPayAmount("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div>
      <h1>Sales</h1>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      {data && (
        <>
          <div className="grid cols-3">
            <div className="card stat"><div className="label">Billed</div><div className="value">{money(data.totals.billed_cents)}</div></div>
            <div className="card stat"><div className="label">Collected</div><div className="value">{money(data.totals.collected_cents)}</div></div>
            <div className="card stat"><div className="label">Outstanding</div><div className="value">{money(data.totals.outstanding_cents)}</div></div>
          </div>
          <div className="card">
            <h2>Receive payment</h2>
            <div className="toolbar">
              <select value={payInvoice} onChange={(e) => setPayInvoice(e.target.value)} aria-label="Invoice">
                <option value="">Select a submitted invoice…</option>
                {data.invoices.filter((i) => i.docstatus === 1 && Number(i.outstanding_amount) > 0).map((i) => (
                  <option key={i.name} value={i.name}>{i.name} — {i.customer} — {money(i.outstanding_amount)} outstanding</option>
                ))}
              </select>
              <input type="number" step="0.01" min="0" placeholder="Amount ($)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} aria-label="Amount" style={{ width: 140 }} />
              <select value={payFrom} onChange={(e) => setPayFrom(e.target.value)} aria-label="Paid from">
                <option value="">Paid from…</option>
                {accounts.map((a) => <option key={a.name} value={a.name}>{a.account_name}</option>)}
              </select>
              <select value={payTo} onChange={(e) => setPayTo(e.target.value)} aria-label="Paid to">
                <option value="">Paid to…</option>
                {accounts.map((a) => <option key={a.name} value={a.name}>{a.account_name}</option>)}
              </select>
              <button className="btn primary" onClick={receive} disabled={!payInvoice || !payAmount || !payFrom || !payTo}>Receive payment</button>
            </div>
            <p className="muted small">Creates a Payment Entry (Receive) and submits it through the ledger, then applies it to the invoice.</p>
          </div>
          <div className="card">
            <h2>Quotations</h2>
            {data.quotations.length === 0 ? <p className="muted">No quotations yet.</p> : (
              <table>
                <thead><tr><th>Name</th><th>Party</th><th>Status</th><th>Total</th><th></th></tr></thead>
                <tbody>
                  {data.quotations.map((q) => (
                    <tr key={q.name}>
                      <td><Link href={`/doc/Quotation/${encodeURIComponent(q.name)}`}>{q.name}</Link></td>
                      <td>{q.party_name}</td>
                      <td>{q.status}</td>
                      <td>{money(q.grand_total)}</td>
                      <td>{q.docstatus === 1 && <button className="btn" onClick={() => convert(q.name)}>Convert to order</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card">
            <h2>Sales Orders</h2>
            {data.orders.length === 0 ? <p className="muted">No sales orders yet.</p> : (
              <table>
                <thead><tr><th>Name</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.name}>
                      <td><Link href={`/doc/Sales%20Order/${encodeURIComponent(o.name)}`}>{o.name}</Link></td>
                      <td>{o.customer}</td>
                      <td>{o.status}</td>
                      <td>{money(o.grand_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card">
            <h2>Sales Invoices</h2>
            {data.invoices.length === 0 ? <p className="muted">No invoices yet.</p> : (
              <table>
                <thead><tr><th>Name</th><th>Customer</th><th>Status</th><th>Total</th><th>Paid</th><th>Outstanding</th></tr></thead>
                <tbody>
                  {data.invoices.map((i) => (
                    <tr key={i.name}>
                      <td><Link href={`/doc/Sales%20Invoice/${encodeURIComponent(i.name)}`}>{i.name}</Link></td>
                      <td>{i.customer}</td>
                      <td>{i.status}</td>
                      <td>{money(i.grand_total)}</td>
                      <td>{money(i.paid_amount)}</td>
                      <td>{money(i.outstanding_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
