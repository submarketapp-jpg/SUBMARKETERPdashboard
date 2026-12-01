// components/DocForm.tsx — the generic document form for any DocType.
// Everything on the form comes from runtime metadata, the way Frappe Desk
// does it: fields + layout (Tab/Section/Column Breaks) from
// app_docfield_render, conditional visibility from depends_on /
// mandatory_depends_on / read_only_depends_on (sandboxed evaluator in
// lib/client), fetch_from auto-fill, action buttons from app_docaction,
// related-record pills from app_doclink, scripts from app_docscript.
// Currency edits in dollars and saves as integer cents. Link fields get an
// async lookup plus click-through (↗) and "+ New". Table fields get an
// inline child grid. The workflow bar shows only the actions this document
// actually supports, and every action writes a visible result into the
// page — never a toast-only dead end. Buttons Desk defines but this app
// has no endpoint for render disabled with the handler named, never as a
// live button that goes nowhere.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, money, evalCondition } from "@/lib/client";
import type { DocField, DocAction, DocLink, DocScript, DocEvent } from "@/lib/meta";
import DocChildGrid from "./DocChildGrid";

type Meta = {
  doctype: string;
  autoname: string;
  is_virtual: boolean;
  is_submittable: boolean;
  is_tree: boolean;
  default_view: string;
  title_field: string;
  search_fields: string;
  fields: DocField[];
  hooks: { controller: string | null; hooks: Record<string, number>; methods: { method: string; line: number }[] };
  actions: DocAction[];
  links: DocLink[];
  scripts: DocScript[];
  doc_events: DocEvent[];
};

type Detail = {
  doc: Record<string, unknown>;
  children: Record<string, Record<string, unknown>[]>;
  history: { action: string; actor: string; changes: unknown; created_at: string }[];
};

type Connection = {
  link_doctype: string;
  link_group: string;
  link_fieldname: string;
  source: string;
  count: number | null;
  reason?: string;
};

function LookupInput({
  doctype, value, onChange, label,
}: { doctype: string; value: string; onChange: (v: string) => void; label: string }) {
  const [opts, setOpts] = useState<{ name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const search = (term: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await api<{ rows: { name: string }[] }>(`/api/lookup?doctype=${encodeURIComponent(doctype)}&q=${encodeURIComponent(term)}`);
        setOpts(r.rows);
        setOpen(true);
      } catch {
        setOpts([]);
      }
    }, 300);
  };
  return (
    <div style={{ position: "relative" }}>
      <input
        value={value}
        onChange={(e) => { onChange(e.target.value); search(e.target.value); }}
        onFocus={() => search(value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={`Search ${doctype}…`}
        aria-label={label}
      />
      {open && opts.length > 0 && (
        <div style={{ position: "absolute", zIndex: 20, background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 8, width: "100%", maxHeight: 200, overflowY: "auto", boxShadow: "0 8px 24px rgba(0,0,0,0.12)" }}>
          {opts.map((o) => (
            <div
              key={o.name}
              style={{ padding: "8px 10px", cursor: "pointer" }}
              onMouseDown={() => { onChange(o.name); setOpen(false); }}
            >
              {o.name}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- layout: fields -> tabs -> sections -> columns (Desk form layout) ----
type Section = { label: string; collapsible: boolean; depends_on: string; columns: DocField[][] };
type Tab = { label: string; sections: Section[] };

function buildLayout(fields: DocField[]): Tab[] {
  const tabs: Tab[] = [];
  let tab: Tab | null = null;
  let section: Section | null = null;
  const newSection = (label: string, collapsible: boolean, depends_on: string): Section => ({
    label, collapsible, depends_on, columns: [[]],
  });
  const ensure = () => {
    if (!tab) { tab = { label: "Details", sections: [] }; tabs.push(tab); }
    if (!section) { section = newSection("", false, ""); tab.sections.push(section); }
  };
  for (const f of fields) {
    if (f.fieldtype === "Tab Break") {
      tab = { label: f.label || "Details", sections: [] };
      tabs.push(tab);
      section = null;
      continue;
    }
    if (f.fieldtype === "Section Break") {
      ensure();
      section = newSection(f.label || "", f.collapsible, f.depends_on || "");
      tab!.sections.push(section);
      continue;
    }
    if (f.fieldtype === "Column Break") {
      ensure();
      section!.columns.push([]);
      continue;
    }
    ensure();
    section!.columns[section!.columns.length - 1].push(f);
  }
  // Fields before the first Tab Break belong to the first tab (Desk rule):
  // if the first tab was created implicitly as "Details" and a real tab
  // follows, merge the implicit tab into the first real one.
  if (tabs.length > 1 && tabs[0].label === "Details") {
    const first = tabs[0];
    tabs[1].sections = [...first.sections, ...tabs[1].sections];
    tabs.shift();
  }
  return tabs.filter((t) => t.sections.some((s) => s.columns.some((c) => c.length > 0)));
}

export default function DocForm({ doctype, name }: { doctype: string; name?: string }) {
  const router = useRouter();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [grids, setGrids] = useState<Record<string, Record<string, unknown>[]>>({});
  const [childMeta, setChildMeta] = useState<Record<string, DocField[]>>({});
  const [history, setHistory] = useState<Detail["history"]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [activeTab, setActiveTab] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const isNew = !name;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const m = await api<Meta>(`/api/meta/${encodeURIComponent(doctype)}`);
        if (cancelled) return;
        setMeta(m);
        if (m.is_virtual) return;
        // Child DocType metadata for every Table field (layout rows are
        // not grid columns — a grid is tabular, not a form).
        const cm: Record<string, DocField[]> = {};
        for (const f of m.fields) {
          if (f.fieldtype === "Table" && f.options) {
            try {
              const child = await api<{ fields: DocField[] }>(`/api/meta/${encodeURIComponent(f.options)}`);
              cm[f.fieldname] = child.fields.filter((x) => !["Tab Break", "Section Break", "Column Break", "HTML", "Button", "Heading", "Fold"].includes(x.fieldtype));
            } catch { /* child DocType may be virtual; the grid labels it */ }
          }
        }
        if (!cancelled) setChildMeta(cm);
        if (!isNew) {
          const d = await api<Detail>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`);
          if (cancelled) return;
          setValues(d.doc);
          setGrids(d.children);
          setHistory(d.history);
          try {
            const c = await api<{ connections: Connection[] }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}/connections`);
            if (!cancelled) setConnections(c.connections);
          } catch { /* link counts are informational */ }
        } else {
          // New document: apply JSON defaults (Frappe `default`) where set.
          const init: Record<string, unknown> = {};
          for (const f of m.fields) {
            if (!f.default_value) continue;
            if (["Table", "Tab Break", "Section Break", "Column Break", "HTML", "Button", "Heading", "Fold"].includes(f.fieldtype)) continue;
            if (f.fieldtype === "Check") init[f.fieldname] = f.default_value === "1" || f.default_value === "true";
            else if (["Int", "Float", "Percent", "Currency"].includes(f.fieldtype)) {
              const n = Number(f.default_value);
              if (Number.isFinite(n)) init[f.fieldname] = f.fieldtype === "Currency" ? Math.round(n * 100) : n;
            } else init[f.fieldname] = f.default_value;
          }
          setValues(init);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [doctype, name, isNew]);

  const docstatus = Number(values.docstatus ?? 0);
  const readOnly = !isNew && docstatus !== 0;
  const needsName = isNew && Boolean(meta) && !meta!.autoname;
  const [docName, setDocName] = useState("");

  const set = (fieldname: string, v: unknown) => {
    setValues((prev) => ({ ...prev, [fieldname]: v }));
    // fetch_from: "<linkfield>.<sourcefield>" — when the link changes,
    // pull the source field off the linked document (Desk auto-fetch).
    if (!meta) return;
    for (const f of meta.fields) {
      if (!f.fetch_from || !f.fetch_from.startsWith(`${fieldname}.`)) continue;
      const srcField = f.fetch_from.slice(fieldname.length + 1);
      const linkField = meta.fields.find((x) => x.fieldname === fieldname);
      if (!linkField || linkField.fieldtype !== "Link" || !linkField.options || !v) continue;
      const target = linkField.options;
      api<{ doc: Record<string, unknown> }>(`/api/doc/${encodeURIComponent(target)}/${encodeURIComponent(String(v))}`)
        .then((d) => {
          if (d.doc && d.doc[srcField] !== undefined && d.doc[srcField] !== null && d.doc[srcField] !== "") {
            setValues((prev) => ({ ...prev, [f.fieldname]: d.doc[srcField] }));
          }
        })
        .catch(() => { /* linked doc may not exist yet */ });
    }
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload: Record<string, unknown> = { ...values };
      for (const [k, rows] of Object.entries(grids)) payload[k] = rows;
      let result: { doc: Record<string, unknown> };
      if (isNew) {
        if (needsName && !docName.trim()) {
          setError("Document name is required for this DocType (it has no autoname).");
          setSaving(false);
          return;
        }
        if (needsName) payload.name = docName.trim();
        result = await api(`/api/doc/${encodeURIComponent(doctype)}`, { method: "POST", body: JSON.stringify(payload) });
        setNotice(`${doctype} ${result.doc.name} created.`);
        router.push(`/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(String(result.doc.name))}`);
      } else {
        result = await api(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, { method: "PATCH", body: JSON.stringify(payload) });
        setValues(result.doc);
        setNotice("Saved.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const action = async (path: string, body?: unknown) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api<Record<string, unknown>>(path, body ? { method: "POST", body: JSON.stringify(body) } : { method: "POST" });
      const summary = JSON.stringify(result, null, 2);
      setNotice(`Done: ${summary.slice(0, 500)}`);
      const d = await api<Detail>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name ?? String((result as { doc?: { name?: string } }).doc?.name ?? ""))}`);
      setValues(d.doc);
      setGrids(d.children);
      setHistory(d.history);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const mapFrom = async (targetDoctype: string, label: string) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ doc: { name: string }; copied_fields: string[] }>(
        `/api/doc/${encodeURIComponent(targetDoctype)}/map-from`,
        { method: "POST", body: JSON.stringify({ source_doctype: doctype, source_name: name }) }
      );
      setNotice(`${label}: created ${targetDoctype} ${result.doc.name} from ${doctype} ${name}. Copied fields: ${result.copied_fields.join(", ") || "none — the target shares no fields with the source"}.`);
      router.push(`/doc/${encodeURIComponent(targetDoctype)}/${encodeURIComponent(String(result.doc.name))}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">Loading…</p>;
  if (error && !meta) return <div className="alert error">{error}</div>;
  if (!meta) return null;
  if (meta.is_virtual) {
    return (
      <div className="alert info">
        <span className="badge virtual">Virtual</span> {doctype} is a virtual DocType — its rows are computed
        by its controller ({meta.hooks.controller ?? "no controller found in source"}), not stored. There is no
        form to fill in.
      </div>
    );
  }

  const tabs = buildLayout(meta.fields.filter((f) => !f.hidden));
  const currentTab = tabs.find((t) => t.label === activeTab) ?? tabs[0];
  const isVisible = (f: DocField) => evalCondition(f.depends_on, values);
  const isRequired = (f: DocField) =>
    f.reqd || (f.mandatory_depends_on ? evalCondition(f.mandatory_depends_on, values) : false);
  const isLocked = (f: DocField) =>
    readOnly || (f.read_only_depends_on ? evalCondition(f.read_only_depends_on, values) : false) || f.read_only;

  const renderField = (f: DocField) => {
    if (!isVisible(f)) return null;
    const v = values[f.fieldname];
    const disabled = isLocked(f);
    const reqd = isRequired(f);
    if (f.fieldtype === "Table") {
      return (
        <div className="field full" key={f.fieldname}>
          <label>{f.label}</label>
          <DocChildGrid
            field={f}
            childFields={childMeta[f.fieldname] ?? []}
            rows={grids[f.fieldname] ?? []}
            onChange={(rows) => setGrids((g) => ({ ...g, [f.fieldname]: rows }))}
            readOnly={disabled}
          />
        </div>
      );
    }
    if (f.fieldtype === "Check") {
      return (
        <div className="field" key={f.fieldname}>
          <label><input type="checkbox" checked={Boolean(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.checked)} /> {f.label}</label>
        </div>
      );
    }
    if (f.fieldtype === "Currency") {
      return (
        <div className="field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input
            type="number" step="0.01" min="0" disabled={disabled}
            value={v === null || v === undefined || v === "" ? "" : Number(v) / 100}
            onChange={(e) => set(f.fieldname, e.target.value === "" ? null : Math.round(Number(e.target.value) * 100))}
            aria-label={f.label}
          />
          <div className="hint">Stored as integer cents · {money(v)}{f.fetch_from ? ` · fetched from ${f.fetch_from}` : ""}</div>
        </div>
      );
    }
    if (f.fieldtype === "Select") {
      const opts = f.options.split("\n").map((s) => s.trim()).filter(Boolean);
      return (
        <div className="field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <select value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label}>
            <option value="">—</option>
            {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      );
    }
    if (f.fieldtype === "Link" || f.fieldtype === "Dynamic Link") {
      const target = f.fieldtype === "Link" ? f.options : String(values[`${f.fieldname}_doctype`] ?? "");
      const val = v === null || v === undefined ? "" : String(v);
      return (
        <div className="field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          {target ? (
            <>
              <LookupInput doctype={target} value={val} onChange={(x) => set(f.fieldname, x || null)} label={f.label} />
              <div className="hint" style={{ display: "flex", gap: 8, marginTop: 4 }}>
                {val && !disabled && (
                  <Link href={`/doc/${encodeURIComponent(target)}/${encodeURIComponent(val)}`}>↗ Open {val}</Link>
                )}
                {!disabled && (
                  <Link href={`/doc/${encodeURIComponent(target)}`}>+ New {target}</Link>
                )}
              </div>
            </>
          ) : (
            <input value={val} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} placeholder="Set the linked DocType first" aria-label={f.label} />
          )}
          {f.fieldtype === "Dynamic Link" && (
            <div className="hint">Linked DocType: {target || "—"} (set {f.fieldname}_doctype)</div>
          )}
        </div>
      );
    }
    if (f.fieldtype === "Date" || f.fieldtype === "Datetime") {
      return (
        <div className="field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input type="date" value={v === null || v === undefined ? "" : String(v).slice(0, 10)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
        </div>
      );
    }
    if (f.fieldtype === "Text" || f.fieldtype === "Small Text" || f.fieldtype === "Long Text" || f.fieldtype === "Text Editor" || f.fieldtype === "Code") {
      return (
        <div className="field full" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <textarea rows={3} value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
        </div>
      );
    }
    if (f.fieldtype === "Int" || f.fieldtype === "Float" || f.fieldtype === "Percent") {
      return (
        <div className="field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input type="number" step="any" value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value === "" ? null : Number(e.target.value))} aria-label={f.label} />
        </div>
      );
    }
    if (f.fieldtype === "HTML") {
      return (
        <div className="field full" key={f.fieldname}>
          <div dangerouslySetInnerHTML={{ __html: f.options || "" }} />
        </div>
      );
    }
    if (f.fieldtype === "Button") {
      const script = meta.scripts.find((s) => s.trigger_field === f.fieldname);
      return (
        <div className="field" key={f.fieldname}>
          <button className="btn" disabled title={script ? `Client script (${script.source_file}): ${script.handler.slice(0, 200)}` : "No client script registered for this button in the Desk metadata"}>
            {f.label || f.fieldname}
          </button>
          <div className="hint">{script ? `Script: ${script.source_file}` : "No script registered"}</div>
        </div>
      );
    }
    return (
      <div className="field" key={f.fieldname}>
        <label>{f.label} {reqd && <span className="req">*</span>}</label>
        <input value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
        <div className="hint">{f.fieldtype}</div>
      </div>
    );
  };

  const base = `/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name ?? "")}`;
  const actions: { id: string; label: string; run: () => void; primary?: boolean }[] = [];
  if (meta.is_submittable && docstatus === 0) actions.push({ id: "submit", label: "Submit", primary: true, run: () => action(`${base}/submit`) });
  if (meta.is_submittable && docstatus === 1) actions.push({ id: "cancel", label: "Cancel", run: () => action(`${base}/cancel`) });
  if (doctype === "CRM Lead" && !isNew) actions.push({ id: "convert", label: "Convert to Deal", primary: true, run: () => action(`${base}/convert`) });
  if (doctype === "Quotation" && docstatus === 1) actions.push({ id: "convert", label: "Convert to Sales Order", primary: true, run: () => action(`${base}/convert`) });
  if (doctype === "Expense Claim" && !isNew) {
    actions.push({ id: "approve", label: "Approve", run: () => action(`${base}/approve`) });
    actions.push({ id: "reject", label: "Reject", run: () => action(`${base}/reject`) });
  }
  if (doctype === "Opportunity" && !isNew) actions.push({ id: "underwrite", label: "Run Underwriting", run: () => action("/api/underwriting", { opportunity: name }) });
  if (doctype === "Loan" && !isNew) actions.push({ id: "schedule", label: "Build Repayment Schedule", run: () => action("/api/portal/sales/loan-schedule", { loan: name }) });
  const workflowLabels = new Set(actions.map((a) => a.label));

  // Desk action buttons (app_docaction), grouped the way Desk groups them.
  // route_new_doc with a target is wired through /api/doc/[target]/map-from.
  // Everything else renders disabled with its handler named — a button that
  // looks live and goes nowhere is worse than one that says why it is off.
  const deskGroups = new Map<string, DocAction[]>();
  for (const a of meta.actions ?? []) {
    if (workflowLabels.has(a.label)) continue;
    const g = deskGroups.get(a.button_group) ?? [];
    g.push(a);
    deskGroups.set(a.button_group, g);
  }
  const deskWired = (meta.actions ?? []).filter((a) => a.action_type === "route_new_doc" && a.target_doctype).length;
  const deskTotal = (meta.actions ?? []).length;

  return (
    <div>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok" style={{ whiteSpace: "pre-wrap" }}>{notice}</div>}
      <div className="toolbar">
        {readOnly ? (
          <span className={`badge ${docstatus === 1 ? "submitted" : "cancelled"}`}>{docstatus === 1 ? "Submitted" : "Cancelled"}</span>
        ) : (
          <span className="badge draft">Draft</span>
        )}
        {!readOnly && (
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? "Saving…" : isNew ? "Create" : "Save"}</button>
        )}
        {actions.map((a) => (
          <button key={a.id} className={`btn${a.primary ? " primary" : ""}`} onClick={a.run} disabled={saving}>{a.label}</button>
        ))}
        {readOnly && <span className="muted small">Submitted documents cannot be edited — cancel first.</span>}
      </div>
      {!isNew && deskTotal > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <h2 style={{ marginTop: 0 }}>Actions <span className="muted small">— {deskWired} of {deskTotal} wired from Desk metadata</span></h2>
          {[...deskGroups.entries()].map(([group, list]) => (
            <div key={group} style={{ marginBottom: 8 }}>
              <div className="muted small" style={{ marginBottom: 4 }}>{group}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {list.map((a) => {
                  const wired = a.action_type === "route_new_doc" && Boolean(a.target_doctype);
                  if (wired) {
                    return (
                      <button key={`${group}:${a.label}`} className="btn" disabled={saving} onClick={() => mapFrom(a.target_doctype!, a.label)} title={`Create ${a.target_doctype} from this ${doctype} (mapped doc)`}>
                        {a.label} →
                      </button>
                    );
                  }
                  return (
                    <button key={`${group}:${a.label}`} className="btn" disabled title={`${a.label}: ${a.action_type} — ${a.handler ? a.handler.slice(0, 160) : "no handler captured"} (${a.source_file || "doctype JSON"})`}>
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="muted small" style={{ marginBottom: 0 }}>
            Buttons with an arrow create the target document from this one. Greyed-out buttons are Desk buttons
            whose client script or server method has no app endpoint yet — the handler is shown on hover.
          </p>
        </div>
      )}
      {!isNew && connections.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <h2 style={{ marginTop: 0 }}>Connected records</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {connections.map((c) => (
              c.count === null ? (
                <span key={`${c.link_doctype}:${c.link_fieldname}`} className="badge" title={c.reason ?? ""}>{c.link_doctype} — {c.reason ?? "not countable"}</span>
              ) : (
                <Link key={`${c.link_doctype}:${c.link_fieldname}`} href={`/doc/${encodeURIComponent(c.link_doctype)}?${encodeURIComponent(c.link_fieldname)}=${encodeURIComponent(String(name))}`} className="badge" style={{ textDecoration: "none" }}>
                  {c.link_doctype} ({c.count})
                </Link>
              )
            ))}
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>Counts come from app_doclink (JSON links + dashboard transactions). Click a pill to open that list filtered to this document.</p>
        </div>
      )}
      <div className="card">
        {needsName && (
          <div className="field">
            <label>Document name <span className="req">*</span></label>
            <input value={docName} onChange={(e) => setDocName(e.target.value)} placeholder={`e.g. ${doctype === "Account" ? "Sales" : "Main"}`} aria-label="Document name" />
            <div className="hint">This DocType has no autoname — the name is entered here.</div>
          </div>
        )}
        {tabs.length > 1 && (
          <div className="toolbar" role="tablist" style={{ marginBottom: 12 }}>
            {tabs.map((t) => (
              <button key={t.label} role="tab" aria-selected={currentTab?.label === t.label} className={`btn${currentTab?.label === t.label ? " primary" : ""}`} onClick={() => setActiveTab(t.label)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        {currentTab && currentTab.sections.map((s, si) => {
          if (s.depends_on && !evalCondition(s.depends_on, values)) return null;
          const body = s.columns.length === 1 ? (
            <div className="form-grid">
              {s.columns[0].map(renderField)}
            </div>
          ) : (
            <div className="form-grid" style={{ gridTemplateColumns: `repeat(${s.columns.length}, 1fr)` }}>
              {s.columns.map((col, ci) => (
                <div key={ci}>{col.map(renderField)}</div>
              ))}
            </div>
          );
          if (!s.label) return <div key={si}>{body}</div>;
          return s.collapsible ? (
            <details key={si} style={{ marginBottom: 12 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, marginBottom: 8 }}>{s.label}</summary>
              {body}
            </details>
          ) : (
            <div key={si} style={{ marginBottom: 12 }}>
              <h3 style={{ margin: "0 0 8px" }}>{s.label}</h3>
              {body}
            </div>
          );
        })}
      </div>
      {!isNew && history.length > 0 && (
        <div className="card">
          <h2>Record history</h2>
          <table>
            <thead><tr><th>When</th><th>Action</th><th>By</th><th>Changes</th></tr></thead>
            <tbody>
              {history.map((h, i) => (
                <tr key={i}>
                  <td className="small">{String(h.created_at).slice(0, 19).replace("T", " ")}</td>
                  <td>{h.action}</td>
                  <td>{h.actor}</td>
                  <td className="mono small">{JSON.stringify(h.changes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(meta.scripts?.length > 0 || (meta.doc_events?.length ?? 0) > 0) && (
        <div className="card">
          <h2>Behavior <span className="muted small">— from the Desk metadata, not hardcoded</span></h2>
          {meta.scripts && meta.scripts.length > 0 && (
            <>
              <h3>Client scripts ({meta.scripts.length})</h3>
              <p className="muted small">Field triggers and form events parsed from the .js files. Shown here so the behavior is visible; the triggers themselves are not executed client-side.</p>
              <table>
                <thead><tr><th>Trigger</th><th>Event</th><th>Type</th><th>Source</th></tr></thead>
                <tbody>
                  {meta.scripts.slice(0, 30).map((s, i) => (
                    <tr key={i}>
                      <td>{s.trigger_field ?? "—"}</td>
                      <td>{s.trigger_event}</td>
                      <td>{s.trigger_type}</td>
                      <td className="small muted">{s.source_file}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {meta.scripts.length > 30 && <p className="muted small">…and {meta.scripts.length - 30} more.</p>}
            </>
          )}
          {meta.doc_events && meta.doc_events.length > 0 && (
            <>
              <h3>Server hooks ({meta.doc_events.length})</h3>
              <table>
                <thead><tr><th>Event</th><th>Handler</th><th>App</th></tr></thead>
                <tbody>
                  {meta.doc_events.map((e, i) => (
                    <tr key={i}>
                      <td>{e.event}</td>
                      <td className="mono small">{e.handler}</td>
                      <td>{e.app}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}
