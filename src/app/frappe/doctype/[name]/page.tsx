// app/frappe/doctype/[name]/page.tsx — one DocType's source record:
// controller hooks + whitelisted methods + doc_events + runtime fields.
"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { DocField } from "@/lib/meta";

type Detail = {
  doctype: string;
  table: string;
  module: string;
  autoname: string;
  is_submittable: boolean;
  is_virtual: boolean;
  fields: DocField[];
  source: { controller: string | null; hooks: Record<string, number>; methods: { method: string; line: number }[] };
  doc_events: Record<string, unknown>;
};

export default function FrappeDocTypePage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  const dt = decodeURIComponent(name);
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Detail>(`/api/frappe/doctype/${encodeURIComponent(dt)}`)
      .then(setD)
      .catch((e) => setError(e.message));
  }, [dt]);

  if (error) return <div className="alert error">{error}</div>;
  if (!d) return <p className="muted">Loading…</p>;

  return (
    <div>
      <p className="muted small"><Link href="/frappe">← Source catalog</Link></p>
      <h1>{d.doctype}</h1>
      <p>
        {d.is_virtual && <span className="badge virtual">Virtual</span>}{" "}
        {d.is_submittable && <span className="badge submitted">Submittable</span>}{" "}
        <span className="muted">Module {d.module} · Table <span className="mono">{d.table}</span> · Autoname <span className="mono">{d.autoname || "—"}</span></span>
      </p>
      <p><Link href={`/doc/${encodeURIComponent(d.doctype)}`} className="btn primary">Open list →</Link></p>
      <div className="grid cols-2">
        <div className="card">
          <h2>Controller</h2>
          <p className="mono small">{d.source.controller ?? "No controller found in the Frappe source repos."}</p>
          {Object.keys(d.source.hooks).length > 0 ? (
            <table>
              <thead><tr><th>Lifecycle hook</th><th>Line</th></tr></thead>
              <tbody>
                {Object.entries(d.source.hooks).map(([h, line]) => <tr key={h}><td>{h}</td><td>{line}</td></tr>)}
              </tbody>
            </table>
          ) : <p className="muted">No lifecycle hooks in the controller.</p>}
          {d.source.methods.length > 0 && (
            <>
              <h3>Whitelisted methods</h3>
              <ul>{d.source.methods.map((m) => <li key={m.method} className="mono small">{m.method} (line {m.line})</li>)}</ul>
            </>
          )}
          {Object.keys(d.doc_events).length > 0 && (
            <>
              <h3>hooks.py doc_events</h3>
              <pre className="mono small">{JSON.stringify(d.doc_events, null, 2)}</pre>
            </>
          )}
        </div>
        <div className="card">
          <h2>Fields ({d.fields.length})</h2>
          <table>
            <thead><tr><th>Field</th><th>Type</th><th>Required</th></tr></thead>
            <tbody>
              {d.fields.map((f) => (
                <tr key={f.fieldname}>
                  <td>{f.label} <span className="muted small">({f.fieldname})</span></td>
                  <td>{f.fieldtype}</td>
                  <td>{f.reqd ? "Yes" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
