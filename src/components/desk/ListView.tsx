"use client";
// ListView — Frappe Desk's List view: in_list_view columns, standard filters
// (in_standard_filter), search, sortable headers, paging, row selection with
// bulk Submit / Cancel / Delete, and a Kanban (Report-style) toggle grouped
// by the DocType's status Select field. Filters live in the URL.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { Plus, Search, LayoutList, Columns3, RefreshCw, X, ChevronUp, ChevronDown, Download } from "lucide-react";
import { api, useApi, Pill, docStatus, Empty, Loading, ErrorBox, Menu, useToast, invalidate, ago } from "@/components/ui";
import { docHref } from "@/nav";
import { Control, DisplayValue, Field, Doc, labelOf, useMeta, NUMERIC } from "./controls";

const PAGE = 50;

const FRIENDLY: Record<string, string> = { "HD Ticket": "Support ticket", "HD Customer": "Helpdesk customer", "HD Agent": "Support agent", "HD Team": "Support team", "HD Article": "Help article", "HD Ticket Type": "Ticket type", "HD Ticket Priority": "Ticket priority", "HD Service Level Agreement": "Service level agreement", "HD Canned Response": "Saved reply" };
export function friendlyName(dt: string) { return FRIENDLY[dt] ?? (dt.startsWith("HD ") ? `Helpdesk ${dt.slice(3).toLowerCase()}` : dt); }
export default function ListView({ doctype, title, newHref, toolbarExtra, columns: forceCols, fixedFilters }: { doctype: string; title?: string; newHref?: string; toolbarExtra?: ReactNode; columns?: string[]; fixedFilters?: Record<string, string> }) {
  const { data: meta, error: metaErr } = useMeta(doctype);
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState(params.get("q") ?? "");
  const view = params.get("view") ?? "list";
  const sort = params.get("sort") ?? "modified";
  const dir = params.get("dir") ?? "desc";
  const page = Number(params.get("page") ?? 0);

  const setParam = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v === null || v === "" ? p.delete(k) : p.set(k, v));
    if (!("page" in patch)) p.delete("page");
    router.replace(`${pathname}?${p}`);
  };
  useEffect(() => {
    const t = setTimeout(() => { if ((params.get("q") ?? "") !== q) setParam({ q }); }, 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const fieldMap = useMemo(() => new Map((meta?.fields ?? []).map((f) => [f.fieldname, f])), [meta]);
  const cols: Field[] = useMemo(() => {
    if (!meta) return [];
    const names = forceCols ?? (meta.list_view.length ? meta.list_view : meta.fields.filter((f) => f.in_list_view).map((f) => f.fieldname));
    let fs = names.map((n) => fieldMap.get(n)).filter(Boolean) as Field[];
    if (!fs.length) fs = meta.fields.filter((f) => ["Data", "Link", "Select", "Date", "Currency"].includes(f.fieldtype) && !f.hidden).slice(0, 4);
    return fs.slice(0, 7);
  }, [meta, fieldMap, forceCols]);
  const titleField = meta ? (meta.title_field || [`${meta.table}_name`, "title", "full_name", "subject", "customer_name", "supplier_name", "item_name", "employee_name", "lead_name"].find((c) => fieldMap.has(c)) || "") : "";
  const filterFields = useMemo(() => (meta?.fields ?? []).filter((f) => f.in_standard_filter && ["Select", "Link", "Check", "Data", "Date"].includes(f.fieldtype)).slice(0, 5), [meta]);
  const statusField = fieldMap.get("status") ?? (meta?.fields ?? []).find((f) => f.fieldtype === "Select" && /status|stage/.test(f.fieldname));

  const known = new Set([...(meta?.fields ?? []).map((f) => f.fieldname), "docstatus", "owner"]);
  const filters: Record<string, string> = { ...fixedFilters };
  for (const [k, v] of params.entries()) if (known.has(k) && v !== "") filters[k] = v;
  const qs = new URLSearchParams({ ...filters, ...(params.get("q") ? { q: params.get("q")! } : {}), sort, dir, limit: String(view === "kanban" ? 300 : PAGE), offset: String(view === "kanban" ? 0 : page * PAGE) });
  const listUrl = meta && !meta.is_virtual ? `/api/doc/${encodeURIComponent(meta.doctype)}?${qs}` : null;
  const { data, error, loading, reload } = useApi<{ rows: Doc[]; total: number }>(listUrl);
  const rows = data?.rows ?? [];

  if (metaErr) return <div className="page"><ErrorBox error={metaErr} /></div>;
  if (!meta) return <div className="page"><Loading rows={8} /></div>;
  if (meta.is_virtual) return <div className="page"><h1>{meta.doctype}</h1><div className="alert info">{meta.doctype} is a virtual DocType: its rows are computed by a controller and are not stored, so there is no list to show.</div></div>;

  const bulk = async (action: "submit" | "cancel" | "delete") => {
    if (!confirm(`${action[0].toUpperCase() + action.slice(1)} ${selected.size} ${meta.doctype} record(s)?`)) return;
    let ok = 0; const errs: string[] = [];
    for (const n of selected) {
      try {
        if (action === "delete") await api(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(n)}`, { method: "DELETE" });
        else await api(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(n)}/${action}`, { method: "POST" });
        ok++;
      } catch (e) { errs.push(`${n}: ${(e as Error).message}`); }
    }
    toast(`${ok} updated${errs.length ? `, ${errs.length} failed` : ""}`, errs.length ? "error" : "ok");
    if (errs.length) console.warn(errs);
    setSelected(new Set());
    invalidate(`/api/doc/${encodeURIComponent(meta.doctype)}`);
    reload();
  };
  const exportCsv = () => {
    const keys = ["name", ...cols.map((c) => c.fieldname)];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [keys.join(","), ...rows.map((r) => keys.map((k) => esc(fieldMap.get(k)?.fieldtype === "Currency" ? Number(r[k] ?? 0) / 100 : r[k])).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${meta.doctype}.csv`;
    a.click();
  };
  const sortBy = (f: string) => setParam({ sort: f, dir: sort === f && dir === "desc" ? "asc" : "desc" });
  const activeFilters = Object.entries(filters).filter(([k]) => !fixedFilters?.[k]);
  const total = data?.total ?? 0;
  const nh = newHref ?? `${docHref(meta.doctype)}/new${activeFilters.length ? `?${new URLSearchParams(Object.fromEntries(activeFilters))}` : ""}`;

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>{title ?? friendlyName(meta.doctype)}</h1>
          <div className="sub">{meta.module} · {loading && !data ? "Loading…" : `${total.toLocaleString()} record${total === 1 ? "" : "s"}`}</div>
        </div>
        <div className="head-actions">
          {toolbarExtra}
          <Link className="btn primary" href={nh}><Plus size={16} /> New {friendlyName(meta.doctype).toLowerCase()}</Link>
        </div>
      </div>
      <div className="list-toolbar">
        <div className="search">
          <Search size={15} className="icon" />
          <input className="input" aria-label={`Search ${meta.doctype}`} placeholder={`Search ${friendlyName(meta.doctype).toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {filterFields.map((f) => (
          <div key={f.fieldname} style={{ width: f.fieldtype === "Check" ? "auto" : 180 }} title={labelOf(f)}>
            {f.fieldtype === "Select" ? (
              <select className="select" aria-label={labelOf(f)} value={filters[f.fieldname] ?? ""} onChange={(e) => setParam({ [f.fieldname]: e.target.value })}>
                <option value="">{labelOf(f)}: All</option>
                {f.options.split("\n").filter(Boolean).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.fieldtype === "Check" ? (
              <label className="check small"><input type="checkbox" checked={filters[f.fieldname] === "1"} onChange={(e) => setParam({ [f.fieldname]: e.target.checked ? "1" : null })} />{labelOf(f)}</label>
            ) : f.fieldtype === "Data" ? (
              <input className="input" aria-label={labelOf(f)} placeholder={labelOf(f)} defaultValue={filters[f.fieldname] ?? ""} onKeyDown={(e) => { if (e.key === "Enter") setParam({ [f.fieldname]: (e.target as HTMLInputElement).value || null }); }} onBlur={(e) => setParam({ [f.fieldname]: e.target.value || null })} />
            ) : f.fieldtype === "Date" ? (
              <input className="input" type="date" aria-label={labelOf(f)} title={labelOf(f)} value={filters[f.fieldname] ?? ""} onChange={(e) => setParam({ [f.fieldname]: e.target.value || null })} />
            ) : (
              <Control f={{ ...f, reqd: false }} value={filters[f.fieldname] ?? ""} onChange={(v) => setParam({ [f.fieldname]: v ? String(v) : null })} />
            )}
          </div>
        ))}
        {meta.is_submittable && (
          <select className="select" style={{ width: 150 }} aria-label="Document status" value={filters.docstatus ?? ""} onChange={(e) => setParam({ docstatus: e.target.value })}>
            <option value="">Any status</option><option value="0">Draft</option><option value="1">Submitted</option><option value="2">Cancelled</option>
          </select>
        )}
        {activeFilters.length > 0 && <button className="btn ghost sm" onClick={() => router.replace(pathname)}><X size={14} /> Clear filters</button>}
        <span className="spacer" />
        {selected.size > 0 && (
          <Menu label={`Actions (${selected.size})`} align="right">
            {(close) => (
              <>
                {meta.is_submittable && <button className="menu-item" onClick={() => { close(); bulk("submit"); }}>Submit</button>}
                {meta.is_submittable && <button className="menu-item" onClick={() => { close(); bulk("cancel"); }}>Cancel</button>}
                <button className="menu-item" style={{ color: "var(--red)" }} onClick={() => { close(); bulk("delete"); }}>Delete</button>
              </>
            )}
          </Menu>
        )}
        <button className="icon-btn" aria-label="Export to CSV" title="Export to CSV" onClick={exportCsv}><Download size={17} /></button>
        <button className="icon-btn" aria-label="Refresh" title="Refresh" onClick={reload}><RefreshCw size={17} /></button>
        {statusField && (
          <div className="btn-split" role="group" aria-label="View">
            <button className={`btn sm ${view === "list" ? "blue" : ""}`} aria-pressed={view === "list"} onClick={() => setParam({ view: null })}><LayoutList size={15} /> List</button>
            <button className={`btn sm ${view === "kanban" ? "blue" : ""}`} aria-pressed={view === "kanban"} onClick={() => setParam({ view: "kanban" })}><Columns3 size={15} /> Board</button>
          </div>
        )}
      </div>
      <ErrorBox error={error} />
      {view === "kanban" && statusField ? (
        <Kanban doctype={meta.doctype} field={statusField} rows={rows} titleField={titleField} cols={cols} onMoved={reload} />
      ) : (
        <div className="table-wrap">
          {loading && !data ? <Loading rows={8} /> : rows.length === 0 ? (
            <Empty title={`No ${friendlyName(meta.doctype).toLowerCase()} yet`} text={activeFilters.length || params.get("q") ? "Nothing matches these filters." : `Create your first ${friendlyName(meta.doctype).toLowerCase()} to get started.`} action={<Link className="btn primary" href={nh}><Plus size={15} /> New {friendlyName(meta.doctype).toLowerCase()}</Link>} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th className="chk"><input type="checkbox" aria-label="Select all" checked={selected.size === rows.length && rows.length > 0} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => String(r.name))) : new Set())} /></th>
                  <SortTh label={titleField ? labelOf(fieldMap.get(titleField)!) : "Name"} f={titleField || "name"} sort={sort} dir={dir} onSort={sortBy} />
                  {cols.filter((c) => c.fieldname !== titleField).map((c) => <SortTh key={c.fieldname} label={labelOf(c)} f={c.fieldname} sort={sort} dir={dir} onSort={sortBy} right={NUMERIC.has(c.fieldtype)} />)}
                  {meta.is_submittable && !cols.some((c) => c.fieldname === "status") && <th>Status</th>}
                  <SortTh label="Updated" f="modified" sort={sort} dir={dir} onSort={sortBy} right />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const n = String(r.name);
                  return (
                    <tr key={n} className={`clickable ${selected.has(n) ? "selected" : ""}`} onClick={() => router.push(docHref(meta.doctype, n))}>
                      <td className="chk" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${n}`} checked={selected.has(n)} onChange={(e) => { const s = new Set(selected); if (e.target.checked) s.add(n); else s.delete(n); setSelected(s); }} /></td>
                      <td>
                        <Link href={docHref(meta.doctype, n)} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>{String((titleField && r[titleField]) || n)}</Link>
                        {titleField && r[titleField] && r[titleField] !== n ? <div className="small muted">{n}</div> : null}
                      </td>
                      {cols.filter((c) => c.fieldname !== titleField).map((c) => (
                        <td key={c.fieldname} className={NUMERIC.has(c.fieldtype) ? "r" : ""} onClick={c.fieldtype === "Link" ? (e) => e.stopPropagation() : undefined}>
                          {c.fieldname === "status" ? <Pill s={r.status || docStatus(r)} /> : <DisplayValue f={c} v={r[c.fieldname]} />}
                        </td>
                      ))}
                      {meta.is_submittable && !cols.some((c) => c.fieldname === "status") && <td><Pill s={docStatus(r)} /></td>}
                      <td className="r muted small">{ago(r.modified)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
      {view !== "kanban" && total > PAGE && (
        <div className="pager">
          <span>{page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total.toLocaleString()}</span>
          <button className="btn sm" disabled={page === 0} onClick={() => setParam({ page: String(page - 1) })}>Previous</button>
          <button className="btn sm" disabled={(page + 1) * PAGE >= total} onClick={() => setParam({ page: String(page + 1) })}>Next</button>
        </div>
      )}
    </div>
  );
}

function SortTh({ label, f, sort, dir, onSort, right }: { label: string; f: string; sort: string; dir: string; onSort: (f: string) => void; right?: boolean }) {
  const on = sort === f;
  return (
    <th className={`sortable ${right ? "r" : ""}`} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"} onClick={() => onSort(f)}>
      {label}{on && (dir === "asc" ? <ChevronUp size={12} style={{ verticalAlign: -1 }} /> : <ChevronDown size={12} style={{ verticalAlign: -1 }} />)}
    </th>
  );
}

function Kanban({ doctype, field, rows, titleField, cols, onMoved }: { doctype: string; field: Field; rows: Doc[]; titleField: string; cols: Field[]; onMoved: () => void }) {
  const toast = useToast();
  const lanes = field.options.split("\n").filter(Boolean);
  const [drag, setDrag] = useState<string | null>(null);
  const move = async (name: string, to: string) => {
    try {
      await api(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, { method: "PATCH", json: { [field.fieldname]: to } });
      toast(`Moved to ${to}`);
      invalidate(`/api/doc/${encodeURIComponent(doctype)}`);
      onMoved();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const money = cols.find((c) => c.fieldtype === "Currency");
  return (
    <div className="kanban">
      {lanes.map((l) => {
        const list = rows.filter((r) => (r[field.fieldname] ?? "") === l);
        return (
          <div key={l} className="kan-col" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) move(drag, l); setDrag(null); }}>
            <h4><span>{l}</span><span className="muted">{list.length}</span></h4>
            {list.map((r) => (
              <Link key={String(r.name)} href={docHref(doctype, String(r.name))} className="kan-card" draggable onDragStart={() => setDrag(String(r.name))}>
                <div style={{ fontWeight: 600 }}>{String((titleField && r[titleField]) || r.name)}</div>
                <div className="small muted">{String(r.name)}</div>
                {money && r[money.fieldname] ? <div className="small" style={{ marginTop: 4 }}><DisplayValue f={money} v={r[money.fieldname]} /></div> : null}
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}
