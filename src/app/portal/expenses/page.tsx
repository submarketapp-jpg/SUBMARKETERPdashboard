// app/portal/expenses/page.tsx — Expense Claims with approval actions.
// Approval does NOT post to the ledger.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, money } from "@/lib/client";

type Resp = {
  rows: { name: string; employee: string; approval_status: string; status: string; total_claimed_amount: string; total_sanctioned_amount: string; is_paid: boolean; posting_date: string }[];
  claimed_cents: number;
  sanctioned_cents: number;
  pending: number;
};

export default function ExpensesPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = async () => {
    try {
      const r = await api<Resp>("/api/portal/expenses");
      setData(r);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  useEffect(() => {
    api<Resp>("/api/portal/expenses")
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  const decide = async (name: string, action: "approve" | "reject") => {
    setError(""); setNotice("");
    try {
      await api(`/api/doc/Expense%20Claim/${encodeURIComponent(name)}/${action}`, { method: "POST" });
      setNotice(`${name} ${action === "approve" ? "approved" : "rejected"}. Approval does not post to the ledger.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div>
      <h1>Expenses</h1>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      {data && (
        <>
          <div className="grid cols-3">
            <div className="card stat"><div className="label">Claimed</div><div className="value">{money(data.claimed_cents)}</div></div>
            <div className="card stat"><div className="label">Sanctioned</div><div className="value">{money(data.sanctioned_cents)}</div></div>
            <div className="card stat"><div className="label">Pending approval</div><div className="value">{data.pending}</div></div>
          </div>
          {data.rows.length === 0 ? <p className="muted">No expense claims yet.</p> : (
            <div className="card">
              <table>
                <thead><tr><th>Claim</th><th>Employee</th><th>Approval</th><th>Claimed</th><th>Sanctioned</th><th>Paid</th><th></th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.name}>
                      <td><Link href={`/doc/Expense%20Claim/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                      <td>{r.employee}</td>
                      <td>{r.approval_status}</td>
                      <td>{money(r.total_claimed_amount)}</td>
                      <td>{money(r.total_sanctioned_amount)}</td>
                      <td>{r.is_paid ? "Yes" : "No"}</td>
                      <td>
                        {r.approval_status !== "Approved" && <button className="btn" onClick={() => decide(r.name, "approve")}>Approve</button>}{" "}
                        {r.approval_status !== "Rejected" && <button className="btn danger" onClick={() => decide(r.name, "reject")}>Reject</button>}
                      </td>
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
