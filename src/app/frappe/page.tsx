// app/frappe/page.tsx — the source catalog as a Desk-style module browser:
// a module rail on the left (count per module), the DocTypes as tiles on
// the right (name, table, autoname, virtual/submittable badges), with
// search + the module filter + virtual-only kept from the old flat table.
// Every column the old table carried is on the tile or the DocType screen.
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { api } from "@/lib/client";

type Row = { name: string; table: string; module: string; autoname: string; is_submittable: boolean; is_virtual: boolean };
type Resp = { total: number; virtual: number; submittable: number; modules: string[]; rows: Row[] };

const PAGE = 100;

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

  // One fetch: the whole catalog (1,322 rows) — filter client-side so the
  // module rail can show true per-module counts.
  useEffect(() => {
    api<Resp>("/api/catalog")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  const term = q.trim().toLowerCase();
  const filtered = useMemo(() => (data?.rows ?? []).filter((r) => {
    if (module && r.module !== module) return false;
    if (term && !r.name.toLowerCase().includes(term)) return false;
    if (onlyVirtual && !r.is_virtual) return false;
    return true;
  }), [data, module, term, onlyVirtual]);

  const moduleCounts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of data?.rows ?? []) c.set(r.module, (c.get(r.module) ?? 0) + 1);
    return c;
  }, [data]);

  const byModule = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of filtered.slice(0, PAGE)) m.set(r.module, [...(m.get(r.module) ?? []), r]);
    return m;
  }, [filtered]);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Submarket</Link>
            <span className="sep" aria-hidden>/</span>
            <span className="cur">Frappe source catalog</span>
          </div>
          <h1>DocTypes</h1>
          <div className="sub">
            {data ? `${data.total} DocTypes from the Frappe repos, each mapped to one Postgres table. Virtual DocTypes (${data.virtual}) have no table — their rows are computed by a controller.` : "Loading…"}
          </div>
        </div>
        <div className="page-actions">
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <div className="filter-wrap" style={{ display: "flex", alignItems: "center", gap: 6, border: "1px solid var(--border-2)", borderRadius: "var(--radius-sm)", padding: "0 10px", height: 32, color: "var(--text-3)" }}>
              <Search size={14} aria-hidden />
              <input
                type="text"
                placeholder="Search DocTypes…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search DocTypes"
                style={{ border: "none", outline: "none", background: "transparent", width: 180 }}
              />
            </div>
            <label className="small" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <input type="checkbox" checked={onlyVirtual} onChange={(e) => setOnlyVirtual(e.target.checked)} /> Virtual only
            </label>
          </div>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && (
        <div className="ws-layout">
          <nav className="ws-nav" aria-label="Modules">
            <div className="ws-app-head">Modules</div>
            <button
              className={`ws-item${module === "" ? " active" : ""}`}
              onClick={() => setModule("")}
              type="button"
            >
              <span>All modules</span>
              <span style={{ marginLeft: "auto", fontSize: 10, opacity: 0.7 }}>{data.total}</span>
            </button>
            {data.modules.map((m) => (
              <button
                key={m}
                className={`ws-item${module === m ? " active" : ""}`}
                onClick={() => setModule(module === m ? "" : m)}
                type="button"
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m}</span>
                <span style={{ marginLeft: "auto", fontSize: 10, opacity: 0.7 }}>{moduleCounts.get(m) ?? 0}</span>
              </button>
            ))}
          </nav>
          <div style={{ minWidth: 0 }}>
            <p className="muted small" style={{ marginTop: 0 }}>
              {filtered.length} of {data.total} DocTypes · {data.virtual} virtual · {data.submittable} submittable
              {module ? ` · module ${module}` : ""}{term ? ` · matching “${q.trim()}”` : ""}
            </p>
            {[...byModule.entries()].map(([mod, rows]) => (
              <div key={mod} style={{ marginBottom: 20 }}>
                <h3 style={{ margin: "0 0 8px" }}>{mod} <span className="muted small">— {rows.length}</span></h3>
                <div className="ws-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
                  {rows.map((r) => (
                    <Link key={r.name} href={`/frappe/doctype/${encodeURIComponent(r.name)}`} className="ws-card" style={{ padding: "8px 0", textDecoration: "none" }}>
                      <h4 style={{ color: "var(--text)", fontSize: 12, letterSpacing: 0, textTransform: "none", fontWeight: 600 }}>
                        {r.name}
                        {r.is_virtual && <span className="badge virtual" style={{ marginLeft: 6 }}>Virtual</span>}
                        {r.is_submittable && <span className="badge submitted" style={{ marginLeft: 6 }}>Submittable</span>}
                      </h4>
                      <div className="ws-links" style={{ padding: "2px 10px 6px" }}>
                        <div className="mono small muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.table || "— (virtual)"}</div>
                        <div className="muted small" style={{ marginTop: 2 }}>autoname {r.autoname || "—"}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {filtered.length === 0 && <p className="muted">No DocTypes match the current filters.</p>}
            {filtered.length > PAGE && <p className="muted small">Showing {PAGE} of {filtered.length} — refine the search to see more.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
