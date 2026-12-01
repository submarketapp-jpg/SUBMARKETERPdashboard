// app/frappe/page.tsx — the source catalog: all 1,322 DocTypes with module,
// table, autoname, submittable + virtual flags. Search + module filter.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client";

type Row = { name: string; table: string; module: string; autoname: string; is_submittable: boolean; is_virtual: boolean };
type Resp = { total: number; virtual: number; submittable: number; modules: string[]; rows: Row[] };

export default function FrappeCatalogPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <FrappeCatalogInner />
    </Suspense>
  );
}

function FrappeCatalogInner() {
  const search = useSearchParams();
  const [q, setQ] = useState(search.get("q") ?? "");
  const [module, setModule] = useState("");
  const [onlyVirtual, setOnlyVirtual] = useState(false);
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (module) params.set("module", module);
    if (onlyVirtual) params.set("virtual", "1");
    api<Resp>(`/api/catalog?${params}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [q, module, onlyVirtual]);

  return (
    <div>
      <h1>Frappe source catalog</h1>
      <p className="muted">1,322 DocTypes from the Frappe repos, each mapped to one Postgres table. Virtual DocTypes (26) have no table — their rows are computed by a controller.</p>
      {error && <div className="alert error">{error}</div>}
      <div className="toolbar">
        <input type="search" placeholder="Search DocTypes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search DocTypes" />
        <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module">
          <option value="">All modules</option>
          {(data?.modules ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <label className="small"><input type="checkbox" checked={onlyVirtual} onChange={(e) => setOnlyVirtual(e.target.checked)} /> Virtual only</label>
        <span className="muted small">{data ? `${data.total} DocTypes · ${data.virtual} virtual · ${data.submittable} submittable` : ""}</span>
      </div>
      {data && (
        <table>
          <thead><tr><th>DocType</th><th>Module</th><th>Table</th><th>Autoname</th><th></th></tr></thead>
          <tbody>
            {data.rows.slice(0, 100).map((r) => (
              <tr key={r.name}>
                <td><Link href={`/frappe/doctype/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                <td>{r.module}</td>
                <td className="mono small">{r.table}</td>
                <td className="mono small">{r.autoname || "—"}</td>
                <td>
                  {r.is_virtual && <span className="badge virtual">Virtual</span>}{" "}
                  {r.is_submittable && <span className="badge submitted">Submittable</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && data.total > 100 && <p className="muted small">Showing 100 of {data.total} — refine the search to see more.</p>}
    </div>
  );
}
