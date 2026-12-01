// app/portal/collections/page.tsx — the Collections Ledger: outstanding
// balances on submitted invoices.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, money } from "@/lib/client";

type Resp = { rows: { name: string; customer: string; posting_date: string; due_date: string; grand_total: string; paid_amount: string; outstanding_amount: string; status: string }[]; total_outstanding_cents: number; count: number };

export default function CollectionsPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Resp>("/api/portal/collections").then(setData).catch((e) => setError(e.message));
  }, []);
  return (
    <div>
      <h1>Collections</h1>
      {error && <div className="alert error">{error}</div>}
      {data && (
        <>
          <div className="card stat">
            <div className="label">Total outstanding (submitted invoices)</div>
            <div className="value">{money(data.total_outstanding_cents)}</div>
            <div className="sub">{data.count} invoices</div>
          </div>
          {data.rows.length === 0 ? <p className="muted">Nothing outstanding.</p> : (
            <div className="card">
              <table>
                <thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th>Total</th><th>Paid</th><th>Outstanding</th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.name}>
                      <td><Link href={`/doc/Sales%20Invoice/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                      <td>{r.customer}</td>
                      <td>{r.due_date?.slice(0, 10) ?? "—"}</td>
                      <td>{money(r.grand_total)}</td>
                      <td>{money(r.paid_amount)}</td>
                      <td>{money(r.outstanding_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
