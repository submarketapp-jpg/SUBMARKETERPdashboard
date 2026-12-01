// components/DocList.tsx — the generic list view for any DocType, rendered
// the way Frappe Desk renders it: a toolbar (search, status filter, count,
// the view switcher as a segmented control, "+ New" on the right), then the
// list as two-line rows — the subject line (title link + status chip) over
// a muted meta line that carries every in_list_view column. Columns come
// from /api/meta (in_list_view fields); rows from /api/doc. Money shows as
// dollars (stored as integer cents); search, docstatus filter and pagination
// are server-side. The view switcher is the Desk view set, driven by the
// DocType's own metadata: Kanban groups by a Select status field, Calendar
// buckets by a Date field, Tree indents by the parent link — a view is only
// offered when the DocType has what the view needs, and the reason is
// shown when it does not.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, displayValue, docStatusBadge } from "@/lib/client";
import type { DocField } from "@/lib/meta";

type Meta = {
  doctype: string;
  is_virtual: boolean;
  is_submittable: boolean;
  is_tree: boolean;
  default_view: string;
  title_field: string;
  search_fields: string;
  fields: DocField[];
  list_view: string[];
};

type ListResp = { rows: Record<string, unknown>[]; total: number };

type View = "list" | "kanban" | "calendar" | "tree";

const VIEW_LABELS: Record<View, string> = { list: "List", kanban: "Kanban", calendar: "Calendar", tree: "Tree" };

export default function DocList({ doctype, onNew }: { doctype: string; onNew: () => void }) {
  const searchParams = useSearchParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // The view is deep-linkable (?view=kanban) and defaults to the DocType's
  // own default_view once meta loads; a URL view wins over the default.
  const [view, setView] = useState<View>(() => {
    const v = searchParams.get("view");
    return v === "kanban" || v === "calendar" || v === "tree" ? v : "list";
  });
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const limit = 25;

  // Link pills land here as ?<field>=<value> (the list API already filters
  // on any known fieldname). Those params become the initial filter set.
  const initialFilters = () => {
    const f: Record<string, string> = {};
    for (const [k, v] of searchParams.entries()) {
      if (["q", "sort", "dir", "limit", "offset", "docstatus", "view"].includes(k)) continue;
      f[k] = v;
    }
    return f;
  };
  const [filters, setFilters] = useState<Record<string, string>>(() => initialFilters());
  const filterEntries = Object.entries(filters);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const m = await api<Meta>(`/api/meta/${encodeURIComponent(doctype)}`);
      setMeta(m);
      if (m.is_virtual) return;
      const params = new URLSearchParams({
        limit: String(view === "list" ? limit : 100),
        offset: String(view === "list" ? offset : 0),
      });
      if (q) params.set("q", q);
      if (status) params.set("docstatus", status);
      for (const [k, v] of Object.entries(filters)) params.set(k, v);
      const r = await api<ListResp>(`/api/doc/${encodeURIComponent(doctype)}?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [doctype, q, status, offset, filters, view]);

  useEffect(() => { load(); }, [load]);

  // Default view from the DocType itself (Frappe default_view), once —
  // unless the URL already picked a view, which wins.
  useEffect(() => {
    if (!meta) return;
    if (searchParams.get("view")) return;
    const dv = (meta.default_view || "").toLowerCase();
    if (dv === "kanban") setView("kanban");
    else if (dv === "calendar" || dv === "gantt") setView("calendar");
    else if (dv === "tree") setView("tree");
  }, [meta?.default_view]);

  const cols = (meta?.fields ?? []).filter((f) => meta?.list_view.includes(f.fieldname)).slice(0, 6);

  // Kanban groups by the DocType's status field. A Select status gives its
  // option list as the columns; a Link status (CRM Lead.status -> CRM Lead
  // Status) groups by the distinct values on the loaded rows. The old
  // fallback — the first Select with options — grouped CRM Lead by
  // naming_series, which is nonsense; an unrecognised status field means
  // no kanban at all, not a wrong one.
  const STATUS_NAMES = ["status", "workflow_state", "stage", "pipeline_stage", "deal_stage", "lead_stage"];
  const kanbanField = meta?.fields.find((f) => STATUS_NAMES.includes(f.fieldname) && ((f.fieldtype === "Select" && f.options) || f.fieldtype === "Link"));
  const kanbanOptions = kanbanField && kanbanField.fieldtype === "Select"
    ? kanbanField.options.split("\n").map((s) => s.trim()).filter(Boolean)
    : [];
  const dateField = meta?.fields.find((f) => (f.fieldtype === "Date" || f.fieldtype === "Datetime"));
  const parentField = meta?.fields.find((f) => f.fieldtype === "Link" && f.options === doctype)
    ?? meta?.fields.find((f) => f.fieldname === `parent_${doctype.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`);

  const available: { view: View; ok: boolean; reason: string }[] = [
    { view: "list", ok: true, reason: "" },
    { view: "kanban", ok: Boolean(kanbanField), reason: kanbanField ? "" : "No status field on this DocType to group by" },
    { view: "calendar", ok: Boolean(dateField), reason: dateField ? "" : "No Date or Datetime field on this DocType to place on a calendar" },
    { view: "tree", ok: Boolean(meta?.is_tree) && Boolean(parentField), reason: !meta?.is_tree ? "Not a tree DocType (is_tree is off)" : !parentField ? "No parent link to the same DocType" : "" },
  ];

  const clearFilters = () => { setFilters({}); setOffset(0); };

  if (error) return <div className="alert error">{error}</div>;

  // The Desk row: subject (title link) over a meta line that carries every
  // list column — nothing is dropped from the old table, it moves into the
  // two-line row.
  const renderRow = (r: Record<string, unknown>) => {
    const st = meta?.is_submittable ? docStatusBadge(Number(r.docstatus)) : null;
    return (
      <div className="desk-row" key={String(r.name)}>
        <div className="row-main">
          <div className="subject">
            <Link href={`/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(String(r.name))}`}>{String(r.name)}</Link>
            {st && <span className={`badge ${st.cls}`}>{st.label}</span>}
          </div>
          {cols.length > 0 && (
            <div className="metas">
              {cols.map((c, i) => (
                <span key={c.fieldname} style={{ display: "inline-flex", alignItems: "baseline" }}>
                  {i > 0 && <span className="sep" aria-hidden>·</span>}
                  <span className="m" title={`${c.label}: ${displayValue(c.fieldtype, r[c.fieldname])}`}>
                    {displayValue(c.fieldtype, r[c.fieldname])}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="row-side">
          <span className="row-mod" title="Modified">{String(r.modified ?? "").slice(0, 10)}</span>
        </div>
      </div>
    );
  };

  // Kanban grouping (from the loaded page; the header says how many).
  // Columns: the static options for a Select status, or the distinct
  // values present for a Link status. A "(no status)" column appears
  // only when a row actually has no status value.
  const kanbanGroups = new Map<string, Record<string, unknown>[]>();
  if (view === "kanban" && kanbanField) {
    for (const o of kanbanOptions) kanbanGroups.set(o, []);
    for (const r of rows) {
      const key = String(r[kanbanField.fieldname] ?? "");
      const arr = kanbanGroups.get(key) ?? [];
      if (!kanbanGroups.has(key)) kanbanGroups.set(key, arr);
      arr.push(r);
    }
  }

  // Calendar buckets (month view on the first Date/Datetime field).
  const calByDay = new Map<string, Record<string, unknown>[]>();
  if (view === "calendar" && dateField) {
    for (const r of rows) {
      const d = String(r[dateField.fieldname] ?? "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const arr = calByDay.get(d) ?? [];
      arr.push(r);
      calByDay.set(d, arr);
    }
  }
  const monthCells: (Date | null)[] = [];
  {
    const y = month.getFullYear();
    const m = month.getMonth();
    const first = new Date(y, m, 1);
    const days = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < first.getDay(); i++) monthCells.push(null);
    for (let d = 1; d <= days; d++) monthCells.push(new Date(y, m, d));
  }

  // Tree depth by parent chain (cycle-guarded).
  const treeRows: { row: Record<string, unknown>; depth: number }[] = [];
  if (view === "tree" && parentField) {
    const byName = new Map(rows.map((r) => [String(r.name), r]));
    const depthOf = (r: Record<string, unknown>): number => {
      let d = 0;
      let cur: Record<string, unknown> | undefined = r;
      const seen = new Set<string>();
      while (cur && d < 10) {
        const p = String(cur[parentField.fieldname] ?? "");
        if (!p || !byName.has(p) || seen.has(p)) break;
        seen.add(p);
        d++;
        cur = byName.get(p);
      }
      return d;
    };
    treeRows.push(...rows.map((r) => ({ row: r, depth: depthOf(r) })).sort((a, b) => a.depth - b.depth || String(a.row.name).localeCompare(String(b.row.name))));
  }

  return (
    <div>
      {/* The Desk list toolbar: search / filters left, view switcher and
          "+ New" right. */}
      <div className="toolbar">
        <input
          type="search"
          placeholder={`Search ${doctype}…`}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOffset(0); }}
          aria-label="Search"
          style={{ maxWidth: 280 }}
        />
        {meta?.is_submittable && (
          <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }} aria-label="Status">
            <option value="">All statuses</option>
            <option value="0">Draft</option>
            <option value="1">Submitted</option>
            <option value="2">Cancelled</option>
          </select>
        )}
        <span className="muted small">{total} records</span>
        <span style={{ flex: 1 }} />
        <div className="segment" role="tablist" aria-label="View">
          {available.map((a) => (
            <button
              key={a.view}
              role="tab"
              aria-selected={view === a.view}
              className={view === a.view ? "active" : ""}
              disabled={!a.ok}
              title={a.ok ? `Switch to ${VIEW_LABELS[a.view]} view` : a.reason}
              onClick={() => setView(a.view)}
            >
              {VIEW_LABELS[a.view]}
            </button>
          ))}
        </div>
        {!meta?.is_virtual && (
          <button className="btn primary" onClick={onNew}>+ New {doctype}</button>
        )}
      </div>
      {filterEntries.length > 0 && (
        <div className="toolbar" style={{ marginTop: -8 }}>
          <span className="muted small">Filtered by:</span>
          {filterEntries.map(([k, v]) => (
            <span key={k} className="badge">{k} = {v}</span>
          ))}
          <button className="btn ghost" onClick={clearFilters}>Clear filters</button>
        </div>
      )}
      {meta?.is_virtual && (
        <div className="alert info">
          <span className="badge virtual">Virtual</span> {doctype} is a virtual DocType: its rows are computed
          by its controller, not stored. There is no list to show — open its controller view from the{" "}
          <Link href={`/frappe/doctype/${encodeURIComponent(doctype)}`}>source catalog</Link>.
        </div>
      )}
      {loading && <p className="muted">Loading…</p>}
      {!loading && !meta?.is_virtual && rows.length === 0 && (
        <div className="desk-list">
          <div style={{ padding: "28px 16px", textAlign: "center" }}>
            <p className="muted" style={{ margin: 0 }}>No {doctype} records yet.</p>
            {!meta?.is_virtual && (
              <button className="btn primary" style={{ marginTop: 10 }} onClick={onNew}>+ New {doctype}</button>
            )}
          </div>
        </div>
      )}
      {!loading && view === "list" && rows.length > 0 && (
        <>
          <div className="desk-list">
            {rows.map(renderRow)}
          </div>
          <div className="toolbar" style={{ marginTop: 10 }}>
            <button className="btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>← Previous</button>
            <span className="muted small">Showing {offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
            <button className="btn" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>Next →</button>
          </div>
        </>
      )}
      {!loading && view === "kanban" && kanbanField && (
        <div>
          <p className="muted small">Grouped by {kanbanField.label} · showing {rows.length} of {total} records on this page.</p>
          <div className="kb-board">
            {[...kanbanGroups.entries()].map(([opt, list]) => (
              <div key={opt || "(empty)"} className="kb-col">
                <div className="kb-head">
                  <span>{opt || "(no status)"}</span>
                  <span className="n">{list.length}</span>
                </div>
                <div className="kb-body">
                  {list.map((r) => (
                    <div key={String(r.name)} className="kb-card">
                      <div className="kb-title">
                        <Link href={`/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(String(r.name))}`}>{String(r.name)}</Link>
                      </div>
                      {cols.slice(0, 2).map((c) => (
                        <div key={c.fieldname} className="kb-meta">{c.label}: {displayValue(c.fieldtype, r[c.fieldname])}</div>
                      ))}
                    </div>
                  ))}
                  {list.length === 0 && <p className="muted small" style={{ margin: 0 }}>Empty</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {!loading && view === "calendar" && dateField && (
        <div>
          <p className="muted small">Placed by {dateField.label} · showing {rows.length} of {total} records on this page.</p>
          <div className="toolbar" style={{ marginBottom: 8 }}>
            <button className="btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>← Prev month</button>
            <strong>{month.toLocaleString("en-US", { month: "long", year: "numeric" })}</strong>
            <button className="btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Next month →</button>
          </div>
          <div className="cal-grid">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="muted small" style={{ fontWeight: 600, textAlign: "center" }}>{d}</div>
            ))}
            {monthCells.map((d, i) => {
              if (!d) return <div key={i} />;
              const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
              const items = calByDay.get(key) ?? [];
              return (
                <div key={i} className="cal-cell">
                  <div className="d">{d.getDate()}</div>
                  {items.slice(0, 3).map((r) => (
                    <div key={String(r.name)} className="ev">
                      <Link href={`/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(String(r.name))}`}>{String(r.name)}</Link>
                    </div>
                  ))}
                  {items.length > 3 && <div className="muted small">+{items.length - 3} more</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {!loading && view === "tree" && parentField && (
        <div>
          <p className="muted small">Tree by {parentField.label} · showing {rows.length} of {total} records on this page.</p>
          <div className="desk-list">
            {treeRows.map(({ row: r, depth }) => (
              <div className="desk-row" key={String(r.name)}>
                <div className="row-main">
                  <div className="subject" style={{ paddingLeft: depth * 18 }}>
                    {depth > 0 && (
                      <span style={{ color: "var(--border-2)", flex: "none", marginLeft: -12 }} aria-hidden>↳</span>
                    )}
                    <Link href={`/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(String(r.name))}`}>{String(r.name)}</Link>
                  </div>
                  {cols.length > 0 && (
                    <div className="metas" style={{ paddingLeft: depth * 18 }}>
                      {cols.map((c, i) => (
                        <span key={c.fieldname} style={{ display: "inline-flex" }}>
                          {i > 0 && <span className="sep" aria-hidden>·</span>}
                          <span className="m">{displayValue(c.fieldtype, r[c.fieldname])}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="row-side">
                  <span className="row-mod">{String(r.modified ?? "").slice(0, 10)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {meta && !loading && (
        <p className="muted small">
          {available.filter((a) => !a.ok && a.view !== "list").map((a) => `${VIEW_LABELS[a.view]} unavailable: ${a.reason}.`).join(" ")}
          {meta.default_view ? `${available.some((a) => !a.ok && a.view !== "list") ? " " : ""}Default view in Desk: ${meta.default_view}.` : ""}
        </p>
      )}
    </div>
  );
}
