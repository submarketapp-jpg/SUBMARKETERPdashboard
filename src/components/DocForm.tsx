// components/DocForm.tsx — the Desk form screen for any DocType, rendered
// the way Frappe Desk renders it: a form header (record title, status chip,
// Save + the workflow buttons + the app_docaction button groups as a Create ▾
// menu and a ⋯ More menu), connections as Desk pills with counts above the
// form, Tab Breaks as tabs, Section Breaks as collapsible cards with small-
// caps headers, Column Breaks as grid columns, labels above controls.
// Behavior metadata (client scripts, server hooks) is presented in Desk
// panels below the form — data, never a dead button: buttons Desk defines
// whose handler has no endpoint here show in the menu with the handler
// named and a "not wired" tag.
// Everything on the form comes from runtime metadata: fields + layout from
// app_docfield_render, conditional visibility from depends_on /
// mandatory_depends_on / read_only_depends_on (sandboxed evaluator in
// lib/client), fetch_from auto-fill, action buttons from app_docaction,
// related-record pills from app_doclink, scripts from app_docscript.
// Currency edits in dollars and saves as integer cents. Link fields get an
// async lookup plus click-through (↗) and "+ New". Table fields get an
// inline child grid.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ExternalLink, Plus } from "lucide-react";
import { api, money, evalCondition, docStatusBadge } from "@/lib/client";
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

// The Desk link control: typeahead over /api/lookup; picking a value fills
// the field; the row below carries the click-through (↗) and + New.
function LookupInput({
  doctype, value, onChange, label, disabled,
}: { doctype: string; value: string; onChange: (v: string) => void; label: string; disabled?: boolean }) {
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
    <div className="desk-link">
      <input
        value={value}
        disabled={disabled}
        onChange={(e) => { onChange(e.target.value); search(e.target.value); }}
        onFocus={() => search(value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={`Search ${doctype}…`}
        aria-label={label}
      />
      {open && opts.length > 0 && (
        <div className="lookup-list">
          {opts.map((o) => (
            <button key={o.name} type="button" onMouseDown={() => { onChange(o.name); setOpen(false); }}>
              {o.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- layout: fields -> tabs -> sections -> columns (Desk form layout) ----
type Section = { label: string; collapsible: boolean; depends_on: string; columns: DocField[][] };
type Tab = { label: string; sections: Section[] };

export type { Section, Tab };

// Shared with the DocType screen (/frappe/doctype/[name]) so the form
// preview there renders with exactly the form's layout logic.
export function buildLayout(fields: DocField[]): Tab[] {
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

export default function DocForm({ doctype, name, mapFromSource }: { doctype: string; name?: string; mapFromSource?: { doctype: string; name: string } }) {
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
  const [menu, setMenu] = useState<"" | "create" | "more">("");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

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
        } else if (mapFromSource) {
          // New document mapped from another (Desk's open_mapped_doc): the
          // target form opens pre-filled from the source document — shared
          // fields, the source selector, child rows — and the user completes
          // and saves it like any new document. Nothing is inserted yet.
          const mapped = await api<{ payload: Record<string, unknown>; copied_fields: string[] }>(
            `/api/doc/${encodeURIComponent(doctype)}/map-from?source_doctype=${encodeURIComponent(mapFromSource.doctype)}&source_name=${encodeURIComponent(mapFromSource.name)}`
          );
          if (cancelled) return;
          const vals: Record<string, unknown> = {};
          const childGrids: Record<string, Record<string, unknown>[]> = {};
          for (const f of m.fields) {
            const v = mapped.payload[f.fieldname];
            if (v === undefined) continue;
            if (f.fieldtype === "Table") childGrids[f.fieldname] = Array.isArray(v) ? v as Record<string, unknown>[] : [];
            else if (!["Tab Break", "Section Break", "Column Break", "HTML", "Button", "Heading", "Fold"].includes(f.fieldtype)) vals[f.fieldname] = v;
          }
          setValues(vals);
          setGrids(childGrids);
          setNotice(`Pre-filled from ${mapFromSource.doctype} ${mapFromSource.name} — copied: ${mapped.copied_fields.join(", ") || "none — the target shares no fields with the source"}.`);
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

  // Close the Desk menus on outside click / Escape.
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest(".desk-menu-wrap")) setMenu("");
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(""); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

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

  const mapFrom = (targetDoctype: string) => {
    // Desk's open_mapped_doc: open the target's NEW form pre-filled from
    // this document (?from=<doctype>/<name>) — nothing is inserted until
    // the user completes and saves it, exactly like Desk.
    setMenu("");
    router.push(`/doc/${encodeURIComponent(targetDoctype)}/new?from=${encodeURIComponent(`${doctype}/${name ?? ""}`)}`);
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
        <div className="desk-field span-2" key={f.fieldname}>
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
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <div className="frow">
            <input type="checkbox" checked={Boolean(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.checked)} aria-label={f.label} />
          </div>
          {f.description && <div className="hint">{f.description}</div>}
        </div>
      );
    }
    if (f.fieldtype === "Currency") {
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input
            type="number" step="0.01" min="0" disabled={disabled}
            value={v === null || v === undefined || v === "" ? "" : Number(v) / 100}
            onChange={(e) => set(f.fieldname, e.target.value === "" ? null : Math.round(Number(e.target.value) * 100))}
            aria-label={f.label}
          />
          <div className="hint">{money(v)} · stored as integer cents{f.fetch_from ? ` · fetched from ${f.fetch_from}` : ""}</div>
        </div>
      );
    }
    if (f.fieldtype === "Select") {
      const opts = f.options.split("\n").map((s) => s.trim()).filter(Boolean);
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <select value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label}>
            <option value="">—</option>
            {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {f.description && <div className="hint">{f.description}</div>}
        </div>
      );
    }
    if (f.fieldtype === "Link" || f.fieldtype === "Dynamic Link") {
      const target = f.fieldtype === "Link" ? f.options : String(values[`${f.fieldname}_doctype`] ?? "");
      const val = v === null || v === undefined ? "" : String(v);
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          {target ? (
            <>
              <LookupInput doctype={target} value={val} onChange={(x) => set(f.fieldname, x || null)} label={f.label} disabled={disabled} />
              <div className="hint">
                {val && !disabled && (
                  <Link href={`/doc/${encodeURIComponent(target)}/${encodeURIComponent(val)}`}><ExternalLink size={10} aria-hidden /> Open {val}</Link>
                )}
                {!disabled && (
                  <Link href={`/doc/${encodeURIComponent(target)}`}><Plus size={10} aria-hidden /> New {target}</Link>
                )}
                {f.fieldtype === "Dynamic Link" && <span>Linked DocType: {target || "—"} (set {f.fieldname}_doctype)</span>}
              </div>
            </>
          ) : (
            <>
              <input value={val} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} placeholder="Set the linked DocType first" aria-label={f.label} />
              {f.fieldtype === "Dynamic Link" && <div className="hint">Linked DocType: — (set {f.fieldname}_doctype)</div>}
            </>
          )}
        </div>
      );
    }
    if (f.fieldtype === "Date" || f.fieldtype === "Datetime") {
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input type="date" value={v === null || v === undefined ? "" : String(v).slice(0, 10)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
          {f.description && <div className="hint">{f.description}</div>}
        </div>
      );
    }
    if (f.fieldtype === "Text" || f.fieldtype === "Small Text" || f.fieldtype === "Long Text" || f.fieldtype === "Text Editor" || f.fieldtype === "Code") {
      return (
        <div className="desk-field span-2" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <textarea rows={3} value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
          {f.description && <div className="hint">{f.description}</div>}
        </div>
      );
    }
    if (f.fieldtype === "Int" || f.fieldtype === "Float" || f.fieldtype === "Percent") {
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label} {reqd && <span className="req">*</span>}</label>
          <input type="number" step="any" value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value === "" ? null : Number(e.target.value))} aria-label={f.label} />
          {f.description && <div className="hint">{f.description}</div>}
        </div>
      );
    }
    if (f.fieldtype === "HTML") {
      return (
        <div className="desk-field span-2" key={f.fieldname}>
          <div dangerouslySetInnerHTML={{ __html: f.options || "" }} />
        </div>
      );
    }
    if (f.fieldtype === "Button") {
      const script = meta.scripts.find((s) => s.trigger_field === f.fieldname);
      return (
        <div className="desk-field" key={f.fieldname}>
          <label>{f.label || f.fieldname}</label>
          <button className="btn" disabled title={script ? `Client script (${script.source_file}): ${script.handler.slice(0, 200)}` : "No client script registered for this button in the Desk metadata"}>
            {f.label || f.fieldname}
          </button>
          <div className="hint">{script ? `Script: ${script.source_file}` : "No script registered"}</div>
        </div>
      );
    }
    return (
      <div className="desk-field" key={f.fieldname}>
        <label>{f.label} {reqd && <span className="req">*</span>}</label>
        <input value={v === null || v === undefined ? "" : String(v)} disabled={disabled} onChange={(e) => set(f.fieldname, e.target.value || null)} aria-label={f.label} />
        <div className="hint">{f.fieldtype}{f.description ? ` · ${f.description}` : ""}</div>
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

  // Desk action buttons (app_docaction), grouped the way Desk groups them:
  // the Create group becomes the Create ▾ menu in the form header; every
  // other group lands in the ⋯ More menu with its group name as separator.
  // route_new_doc with a target is wired through /api/doc/[target]/map-from.
  const deskActions = (meta.actions ?? []).filter((a) => !workflowLabels.has(a.label));
  const createActions = deskActions.filter((a) => a.button_group === "Create");
  const moreActions = deskActions.filter((a) => a.button_group !== "Create");
  const moreGroups = [...new Set(moreActions.map((a) => a.button_group))];
  const wiredCount = (meta.actions ?? []).filter((a) => a.action_type === "route_new_doc" && a.target_doctype).length;

  const status = docStatusBadge(docstatus);
  const modified = String(values.modified ?? "");
  const modifiedBy = String(values.modified_by ?? "");

  const sectionOpen = (key: string, collapsible: boolean) =>
    collapsible ? (openSections[key] ?? false) : true;

  const renderSection = (s: Section, tabLabel: string, si: number) => {
    if (s.depends_on && !evalCondition(s.depends_on, values)) return null;
    const body = s.columns.length === 1 ? (
      <div className="desk-cols cols-1">{s.columns[0].map(renderField)}</div>
    ) : (
      <div className="desk-cols">
        {s.columns.map((col, ci) => (
          <div key={ci} style={{ display: "contents" }}>{col.map(renderField)}</div>
        ))}
      </div>
    );
    const key = `${tabLabel}:${si}`;
    if (!s.label) return <div key={si} className="desk-section" style={{ border: "none", background: "transparent", padding: 0, margin: 0 }}>{body}</div>;
    const open = sectionOpen(key, s.collapsible);
    return (
      <div key={si} className={`desk-section${open ? " open" : ""}`}>
        <button
          type="button"
          className="desk-section-head"
          aria-expanded={open}
          onClick={s.collapsible ? () => setOpenSections((o) => ({ ...o, [key]: !open })) : undefined}
          style={s.collapsible ? undefined : { cursor: "default" }}
        >
          <span className="s-label">{s.label}</span>
          {s.collapsible && <span className="s-caret"><ChevronDown size={14} aria-hidden /></span>}
        </button>
        {open && <div className="desk-section-body">{body}</div>}
      </div>
    );
  };

  return (
    <div>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok" style={{ whiteSpace: "pre-wrap" }}>{notice}</div>}

      {/* The Desk form header: crumbs, title + status, actions right. */}
      <div className="desk-head">
        <div className="desk-title-wrap">
          <div className="crumbs" style={{ marginBottom: 4 }}>
            <Link href={`/doc/${encodeURIComponent(doctype)}`}>{doctype}</Link>
            <span className="sep" aria-hidden>/</span>
            <span className="cur">{isNew ? "New" : (name ?? "")}</span>
          </div>
          <h2 className="desk-title">
            {isNew ? `New ${doctype}` : (name ?? "")}
            {!isNew && <span className={`badge ${status.cls}`}>{status.label}</span>}
            {meta.is_virtual && <span className="badge virtual">Virtual</span>}
          </h2>
          <div className="desk-sub">
            <span className="mono">{isNew ? `new · autoname ${meta.autoname || "manual"}` : String(name ?? "")}</span>
            {!isNew && modified && (
              <>
                <span className="sep" aria-hidden>·</span>
                <span>Modified {modified.slice(0, 16).replace("T", " ")}{modifiedBy ? ` by ${modifiedBy}` : ""}</span>
              </>
            )}
            {!readOnly && <><span className="sep" aria-hidden>·</span><span className="muted">Draft — editable</span></>}
          </div>
        </div>
        <div className="desk-actions">
          {!readOnly && (
            <button className="btn primary" onClick={save} disabled={saving}>{saving ? "Saving…" : isNew ? "Create" : "Save"}</button>
          )}
          {actions.map((a) => (
            <button key={a.id} className={`btn${a.primary ? " primary" : ""}`} onClick={a.run} disabled={saving}>{a.label}</button>
          ))}
          {!isNew && createActions.length > 0 && (
            <div className="desk-menu-wrap">
              <button className="btn" onClick={() => setMenu(menu === "create" ? "" : "create")} aria-haspopup="true" aria-expanded={menu === "create"}>
                Create <ChevronDown size={12} aria-hidden />
              </button>
              {menu === "create" && (
                <div className="desk-menu" role="menu">
                  <div className="m-head">Create — Desk buttons ({wiredCount} of {(meta.actions ?? []).length} wired)</div>
                  {createActions.map((a) => {
                    const wired = a.action_type === "route_new_doc" && Boolean(a.target_doctype);
                    if (wired) {
                      return (
                        <button key={`c:${a.label}`} className="m-item" onClick={() => { setMenu(""); mapFrom(a.target_doctype!); }} role="menuitem">
                          {a.label}
                          <span className="tag live">→ {a.target_doctype}</span>
                        </button>
                      );
                    }
                    return (
                      <button key={`c:${a.label}`} className="m-item" disabled title={`${a.label}: ${a.action_type} — ${a.handler ? a.handler.slice(0, 200) : "no handler captured"} (${a.source_file || "doctype JSON"})`} role="menuitem">
                        {a.label}
                        <span className="tag">not wired</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {!isNew && moreActions.length > 0 && (
            <div className="desk-menu-wrap">
              <button className="btn ghost" onClick={() => setMenu(menu === "more" ? "" : "more")} aria-haspopup="true" aria-expanded={menu === "more"} title={`Desk button groups: ${moreGroups.join(", ")}`} aria-label="More actions">
                ⋯
              </button>
              {menu === "more" && (
                <div className="desk-menu" role="menu">
                  {moreGroups.map((g) => (
                    <div key={g}>
                      <div className="m-head">{g}</div>
                      {moreActions.filter((a) => a.button_group === g).map((a) => {
                        const wired = a.action_type === "route_new_doc" && Boolean(a.target_doctype);
                        if (wired) {
                          return (
                            <button key={`${g}:${a.label}`} className="m-item" onClick={() => { setMenu(""); mapFrom(a.target_doctype!); }} role="menuitem">
                              {a.label}
                              <span className="tag live">→ {a.target_doctype}</span>
                            </button>
                          );
                        }
                        return (
                          <button key={`${g}:${a.label}`} className="m-item" disabled title={`${a.label}: ${a.action_type} — ${a.handler ? a.handler.slice(0, 200) : "no handler captured"} (${a.source_file || "doctype JSON"})`} role="menuitem">
                            {a.label}
                            <span className="tag">not wired</span>
                          </button>
                        );
                      })}
                      <div className="m-sep" />
                    </div>
                  ))}
                  <div className="m-head">Notes</div>
                  <div style={{ padding: "2px 10px 8px", fontSize: 10, color: "var(--text-3)" }}>
                    Buttons with → create the target document from this one (mapped doc). “Not wired” buttons are
                    Desk buttons whose client script or server method has no app endpoint yet — hover for the handler.
                  </div>
                </div>
              )}
            </div>
          )}
          {readOnly && <span className="muted small">Submitted documents cannot be edited — cancel first.</span>}
        </div>
      </div>

      {/* Connections — Desk renders these pills above the form. */}
      {!isNew && connections.length > 0 && (
        <div className="desk-pills">
          {connections.map((c) => (
            c.count === null ? (
              <span key={`${c.link_doctype}:${c.link_fieldname}`} className="desk-pill ghost" title={c.reason ?? ""}>
                {c.link_doctype}
                <span className="pill-count">—</span>
              </span>
            ) : (
              <Link key={`${c.link_doctype}:${c.link_fieldname}`} href={`/doc/${encodeURIComponent(c.link_doctype)}?${encodeURIComponent(c.link_fieldname)}=${encodeURIComponent(String(name))}`} className="desk-pill">
                {c.link_doctype}
                <span className="pill-count">{c.count}</span>
              </Link>
            )
          ))}
        </div>
      )}

      <div className="desk-section">
        {needsName && (
          <div className="desk-section-body" style={{ border: "none" }}>
            <div className="desk-cols cols-1">
              <div className="desk-field">
                <label>Document name <span className="req">*</span></label>
                <input value={docName} onChange={(e) => setDocName(e.target.value)} placeholder={`e.g. ${doctype === "Account" ? "Sales" : "Main"}`} aria-label="Document name" />
                <div className="hint">This DocType has no autoname — the name is entered here.</div>
              </div>
            </div>
          </div>
        )}
        {tabs.length > 1 && (
          <div className="tabs" role="tablist" style={{ padding: "4px 16px 0", margin: "0 -16px 12px", borderBottom: "1px solid var(--border)" }}>
            {tabs.map((t) => (
              <button key={t.label} role="tab" aria-selected={currentTab?.label === t.label} className={currentTab?.label === t.label ? "active" : ""} onClick={() => setActiveTab(t.label)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div style={{ padding: "4px 16px 12px" }}>
          {currentTab && currentTab.sections.map((s, si) => renderSection(s, currentTab.label, si))}
        </div>
      </div>

      {/* Activity — Desk's timeline of what happened to this record. */}
      {!isNew && history.length > 0 && (
        <div className="desk-section open">
          <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
            <span className="s-label">Activity</span>
            <span className="s-hint">{history.length} events · from app_audit</span>
          </button>
          <div className="desk-section-body">
            <div className="timeline">
              {history.map((h, i) => (
                <div key={i} className="tl-item">
                  <div className="tl-what">
                    {h.action}
                    <span className="tl-actor">by {h.actor}</span>
                    <span className="tl-when">{String(h.created_at).slice(0, 19).replace("T", " ")}</span>
                  </div>
                  {h.changes && Object.keys(h.changes as Record<string, unknown>).length > 0 && (
                    <div className="tl-detail mono">{JSON.stringify(h.changes)}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Behavior — the Desk metadata behind this form, visible as panels. */}
      {(meta.scripts?.length > 0 || (meta.doc_events?.length ?? 0) > 0) && (
        <div className="desk-section open">
          <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
            <span className="s-label">Desk behavior</span>
            <span className="s-hint">
              {meta.scripts.length} client scripts · {meta.doc_events?.length ?? 0} server hooks · from the Desk metadata, not hardcoded
              <ChevronRight size={12} aria-hidden style={{ marginLeft: 6, verticalAlign: "-2px" }} />
            </span>
          </button>
          <div className="desk-section-body">
            {meta.scripts && meta.scripts.length > 0 && (
              <>
                <div className="muted small" style={{ marginBottom: 6 }}>
                  Field triggers and form events parsed from the .js files ({doctype}.js, {doctype.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_list.js) — the triggers are listed, not executed client-side.
                </div>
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
                <h3 style={{ marginTop: 14 }}>Server hooks (hooks.py doc_events)</h3>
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
        </div>
      )}
    </div>
  );
}
