// app/portal/accounts/page.tsx — bank accounts + chart of accounts.
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Resp = {
  banks: { name: string; account_name: string; bank: string; account_number: string; is_default: boolean; disabled: boolean }[];
  accounts: { name: string; account_name: string; account_type: string; parent_account: string; is_group: boolean; disabled: boolean }[];
  bank_count: number;
  account_count: number;
};

export default function AccountsPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Resp>("/api/portal/accounts").then(setData).catch((e) => setError(e.message));
  }, []);
  return (
    <div>
      <h1>Accounts</h1>
      {error && <div className="alert error">{error}</div>}
      {data && (
        <>
          <div className="card">
            <h2>Bank accounts ({data.bank_count})</h2>
            {data.banks.length === 0 ? <p className="muted">No bank accounts yet.</p> : (
              <table>
                <thead><tr><th>Account</th><th>Bank</th><th>Number</th><th>Default</th></tr></thead>
                <tbody>
                  {data.banks.map((b) => (
                    <tr key={b.name}><td>{b.account_name}</td><td>{b.bank}</td><td>{b.account_number}</td><td>{b.is_default ? "Yes" : ""}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card">
            <h2>Chart of accounts ({data.account_count})</h2>
            {data.accounts.length === 0 ? <p className="muted">The chart is empty — seed it from the accounting setup.</p> : (
              <table>
                <thead><tr><th>Account</th><th>Type</th><th>Parent</th><th>Group</th></tr></thead>
                <tbody>
                  {data.accounts.map((a) => (
                    <tr key={a.name}><td>{a.account_name}</td><td>{a.account_type}</td><td>{a.parent_account ?? "—"}</td><td>{a.is_group ? "Yes" : ""}</td></tr>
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
