// app/frappe/workflows/page.tsx — the workflow crosswalk: what is
// implemented in this app, and which Frappe controller hooks/methods have
// no implementation yet (listed, never hidden).
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Resp = {
  implemented: { id: string; name: string; doctypes: string[]; ledger: string; note: string }[];
  unimplemented: { doctype: string; controller: string | null; hooks: string[]; methods: string[] }[];
  unimplemented_count: number;
  other_hooks: { doctype: string; controller: string | null; hooks: string[] }[];
  other_hooks_count: number;
};

export default function WorkflowsPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Resp>("/api/frappe/workflows").then(setData).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div>
      <h1>Workflows</h1>
      <p className="muted">Implemented workflows in this app, and the Frappe controller hooks that have no implementation here yet.</p>
      <h2>Implemented ({data.implemented.length})</h2>
      {data.implemented.map((w) => (
        <div className="card" key={w.id}>
          <h3 style={{ marginTop: 0 }}>{w.name}</h3>
          <p>{w.note}</p>
          <p className="small">DocTypes: {w.doctypes.join(", ")}</p>
          <p className="small">Ledger: {w.ledger}</p>
        </div>
      ))}
      <h2>Not yet implemented ({data.unimplemented_count})</h2>
      <p className="muted">Controller hooks and whitelisted methods found in the Frappe source with no app-side implementation. A submit that needs one of these hooks fails with the hook named — the document status never flips.</p>
      {data.unimplemented.slice(0, 100).map((u) => (
        <div className="card" key={u.doctype}>
          <h3 style={{ marginTop: 0 }}>{u.doctype}</h3>
          <p className="mono small">{u.controller ?? "no controller"}</p>
          {u.hooks.length > 0 && <p className="small">Hooks: {u.hooks.join(", ")}</p>}
          {u.methods.length > 0 && <p className="small">Methods: {u.methods.join(", ")}</p>}
        </div>
      ))}
      {data.unimplemented_count > 100 && <p className="muted small">Showing 100 of {data.unimplemented_count}.</p>}
      <h2>Other lifecycle hooks ({data.other_hooks_count})</h2>
      <p className="muted">Hooks that fire on load, save, or delete — not on submit. They have no app-side implementation yet and do not block a submit or cancel.</p>
      {data.other_hooks.slice(0, 100).map((u) => (
        <div className="card" key={u.doctype}>
          <h3 style={{ marginTop: 0 }}>{u.doctype}</h3>
          <p className="mono small">{u.controller ?? "no controller"}</p>
          <p className="small">Hooks: {u.hooks.join(", ")}</p>
        </div>
      ))}
      {data.other_hooks_count > 100 && <p className="muted small">Showing 100 of {data.other_hooks_count}.</p>}
    </div>
  );
}
