"use client";
// FormView — Frappe Desk's Form, screen for screen: tabs (Tab Break),
// sections (Section Break, collapsible), columns (Column Break), every
// control by fieldtype, depends_on / mandatory_depends_on /
// read_only_depends_on, fetch_from, child tables (Table) as editable grids,
// Save / Submit / Cancel / Amend, the "Create" dropdown from the DocType's
// route_new_doc actions (mapped docs), the "..." menu, the connections
// dashboard, attachments, comments and the activity timeline.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Plus, Trash2, Pencil, Printer, Copy, Star, Paperclip, MessageSquare, ArrowLeft } from "lucide-react";
import { api, Pill, docStatus, useToast, Menu, Drawer, Loading, ErrorBox, ago, fmtDate, invalidate, today, initials } from "@/components/ui";
import { evalCondition } from "@/lib/client";
import { docHref } from "@/nav";
import { Control, DisplayValue, Field, Meta, Doc, labelOf, useMeta, isEmpty, LAYOUT, NO_VALUE, NUMERIC } from "./controls";

type Section = { key: string; label: string; collapsible: boolean; depends_on: string; columns: Field[][] };
type Tab = { key: string; label: string; sections: Section[] };

export function buildLayout(fields: Field[]): Tab[] {
  const tabs: Tab[] = [];
  let tab: Tab = { key: "details", label: "Details", sections: [] };
  let sec: Section = { key: "s0", label: "", collapsible: false, depends_on: "", columns: [[]] };
  const pushSec = () => {
    if (sec.columns.some((c) => c.length)) {
      sec.columns = sec.columns.filter((c) => c.length);
      tab.sections.push(sec);
    }
  };
  const pushTab = () => {
    pushSec();
    if (tab.sections.length) tabs.push(tab);
  };
  for (const f of [...fields].sort((a, b) => a.idx - b.idx)) {
    if (f.fieldtype === "Tab Break") {
      pushTab();
      tab = { key: f.fieldname, label: labelOf(f), sections: [] };
      sec = { key: `${f.fieldname}-s`, label: "", collapsible: false, depends_on: "", columns: [[]] };
    } else if (f.fieldtype === "Section Break") {
      pushSec();
      const lbl = f.label && f.label !== f.fieldname ? f.label : "";
      sec = { key: f.fieldname, label: lbl, collapsible: f.collapsible, depends_on: f.depends_on, columns: [[]] };
    } else if (f.fieldtype === "Column Break") {
      sec.columns.push([]);
    } else if (!f.hidden && !["HTML", "Button", "Fold", "Heading", "Image"].includes(f.fieldtype) && f.fieldname !== "amended_from") {
      sec.columns[sec.columns.length - 1].push(f);
    }
  }
  pushTab();
  return tabs;
}

function defaultsFor(meta: Meta): Doc {
  const d: Doc = {};
  for (const f of meta.fields) {
    if (NO_VALUE.has(f.fieldtype)) {
      if (f.fieldtype === "Table") d[f.fieldname] = [];
      continue;
    }
    const dv = f.default_value;
    if (f.fieldname === "naming_series" && f.options) d[f.fieldname] = f.options.split("\n")[0];
    if (!dv) continue;
    if (dv === "Today" || dv === "today") d[f.fieldname] = today();
    else if (dv === "Now") d[f.fieldname] = new Date().toISOString().slice(0, 19);
    else if (dv.startsWith("eval:") || dv.startsWith(":")) continue;
    else if (NUMERIC.has(f.fieldtype) || f.fieldtype === "Check") d[f.fieldname] = Number(dv);
    else d[f.fieldname] = dv;
  }
  return d;
}

const linkFetchCache = new Map<string, Promise<Doc | null>>();
function fetchLinked(doctype: string, name: string) {
  const k = `${doctype}::${name}`;
  if (!linkFetchCache.has(k)) linkFetchCache.set(k, api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`).then((r) => r.doc).catch(() => null));
  return linkFetchCache.get(k)!;
}

/** Apply fetch_from for fields that read from `changed` (a Link field). */
async function applyFetchFrom(meta: Meta, doc: Doc, changed: string): Promise<Doc> {
  const link = meta.fields.find((f) => f.fieldname === changed);
  if (!link || (link.fieldtype !== "Link" && link.fieldtype !== "Dynamic Link")) return {};
  const targets = meta.fields.filter((f) => f.fetch_from && f.fetch_from.split(".")[0] === changed);
  if (!targets.length) return {};
  const val = doc[changed];
  if (!val) return Object.fromEntries(targets.filter((t) => !t.fetch_if_empty).map((t) => [t.fieldname, null]));
  const linkDt = link.fieldtype === "Link" ? link.options : String(doc[link.options] ?? "");
  const src = await fetchLinked(linkDt, String(val));
  if (!src) return {};
  const out: Doc = {};
  for (const t of targets) {
    const key = t.fetch_from.split(".")[1];
    if (t.fetch_if_empty && !isEmpty(doc[t.fieldname])) continue;
    out[t.fieldname] = src[key] ?? null;
  }
  return out;
}

export function useFieldState(meta: Meta | undefined, doc: Doc) {
  return useCallback(
    (f: Field) => {
      const visible = !f.depends_on || evalCondition(f.depends_on, doc);
      const reqd = f.reqd || (f.mandatory_depends_on ? evalCondition(f.mandatory_depends_on, doc) : false);
      const ro = f.read_only || (f.read_only_depends_on ? evalCondition(f.read_only_depends_on, doc) : false);
      return { visible, reqd, ro };
    },
    [doc]
  );
}

export default function FormView({ doctype, name, title, back, renderHeader, hideSidebar }: { doctype: string; name: string | null; title?: string; back?: { href: string; label: string }; renderHeader?: (ctx: { doc: Doc; meta: Meta }) => ReactNode; hideSidebar?: boolean }) {
  const { data: meta, error: metaErr } = useMeta(doctype);
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState<Doc | null>(null);
  const [history, setHistory] = useState<{ action: string; actor: string; created_at: string; changes?: unknown }[]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Load the document (or build a new one: defaults + ?field=value + mapped-from).
  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    (async () => {
      setLoadErr(null);
      try {
        if (name) {
          const r = await api<{ doc: Doc; children: Record<string, Doc[]>; history: typeof history }>(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name)}`);
          const full = { ...r.doc, ...r.children };
          for (const f of meta.fields) if (f.fieldtype === "Table" && !Array.isArray(full[f.fieldname])) full[f.fieldname] = [];
          if (!cancelled) { setDoc(full); setSaved(full); setHistory(r.history ?? []); }
        } else {
          let d = defaultsFor(meta);
          const fromDt = params.get("from_doctype"), fromName = params.get("from_name");
          if (fromDt && fromName) {
            const m = await api<{ payload: Doc }>(`/api/doc/${encodeURIComponent(meta.doctype)}/map-from?source_doctype=${encodeURIComponent(fromDt)}&source_name=${encodeURIComponent(fromName)}`);
            d = { ...d, ...m.payload };
          }
          const known = new Set(meta.fields.map((f) => f.fieldname));
          for (const [k, v] of params.entries()) if (known.has(k)) d[k] = v;
          if (!cancelled) { setDoc(d); setSaved(null); setHistory([]); }
        }
      } catch (e) { if (!cancelled) setLoadErr((e as Error).message); }
    })();
    return () => { cancelled = true; };
  }, [meta, name, params, reloadKey]);

  const layout = useMemo(() => (meta ? buildLayout(meta.fields) : []), [meta]);
  const state = useFieldState(meta, doc ?? {});
  const status = doc ? docStatus(doc) : "";
  const ds = Number(doc?.docstatus ?? 0);
  const readOnlyDoc = ds !== 0;
  const dirty = useMemo(() => doc && saved && JSON.stringify(doc) !== JSON.stringify(saved), [doc, saved]);
  const isNew = !name;

  const set = useCallback(async (field: string, v: unknown) => {
    setDoc((d) => ({ ...(d ?? {}), [field]: v }));
    setInvalid((s) => { if (!s.has(field)) return s; const n = new Set(s); n.delete(field); return n; });
    if (meta) {
      const patch = await applyFetchFrom(meta, { ...(doc ?? {}), [field]: v }, field);
      if (Object.keys(patch).length) setDoc((d) => ({ ...(d ?? {}), ...patch }));
    }
  }, [meta, doc]);

  const validate = () => {
    if (!meta || !doc) return false;
    const bad = new Set<string>();
    for (const f of meta.fields) {
      if (NO_VALUE.has(f.fieldtype) && f.fieldtype !== "Table") continue;
      const s = state(f);
      if (!s.visible || f.hidden || s.ro) continue;
      if (s.reqd && isEmpty(doc[f.fieldname])) bad.add(f.fieldname);
    }
    setInvalid(bad);
    if (bad.size) {
      const labels = meta.fields.filter((f) => bad.has(f.fieldname)).map(labelOf);
      setSaveErr(`Missing required fields: ${labels.join(", ")}`);
      const ti = layout.findIndex((t) => t.sections.some((s) => s.columns.flat().some((f) => bad.has(f.fieldname))));
      if (ti >= 0) setTab(ti);
      return false;
    }
    return true;
  };

  const payload = () => {
    const out: Doc = {};
    for (const f of meta!.fields) {
      if (LAYOUT.has(f.fieldtype)) continue;
      if (f.fieldname in doc!) out[f.fieldname] = doc![f.fieldname];
    }
    return out;
  };

  const save = async (submit = false) => {
    if (!meta || !doc) return;
    setSaveErr(null);
    if (!validate()) return;
    setBusy(submit ? "submit" : "save");
    try {
      const body = { ...payload(), ...(submit ? { _submit: true } : {}) };
      if (isNew) {
        const r = await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(meta.doctype)}`, { method: "POST", json: body });
        toast(`${meta.doctype} ${r.doc.name} ${submit ? "submitted" : "saved"}`);
        invalidate(`/api/doc/${encodeURIComponent(meta.doctype)}`);
        router.replace(docHref(meta.doctype, String(r.doc.name)));
      } else {
        await api(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name!)}`, { method: "PATCH", json: body });
        toast(submit ? "Submitted" : "Saved");
        invalidate(`/api/doc/${encodeURIComponent(meta.doctype)}`);
        setReloadKey((k) => k + 1);
      }
    } catch (e) { setSaveErr((e as Error).message); } finally { setBusy(null); }
  };

  const lifecycle = async (action: "submit" | "cancel") => {
    if (!meta || !name) return;
    if (action === "cancel" && !confirm(`Cancel ${name}? This reverses its ledger entries.`)) return;
    setBusy(action); setSaveErr(null);
    try {
      await api(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name)}/${action}`, { method: "POST" });
      toast(action === "submit" ? "Submitted" : "Cancelled");
      invalidate(`/api/doc/${encodeURIComponent(meta.doctype)}`);
      setReloadKey((k) => k + 1);
    } catch (e) { setSaveErr((e as Error).message); } finally { setBusy(null); }
  };

  const del = async () => {
    if (!meta || !name || !confirm(`Delete ${meta.doctype} ${name}? This cannot be undone.`)) return;
    try {
      await api(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name)}`, { method: "DELETE" });
      toast("Deleted");
      invalidate(`/api/doc/${encodeURIComponent(meta.doctype)}`);
      router.push(docHref(meta.doctype));
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const duplicate = () => {
    if (!meta || !doc) return;
    const copy = { ...payload() };
    for (const k of ["name", "docstatus", "status", "amended_from", "outstanding_amount"]) delete copy[k];
    sessionStorage.setItem(`dup:${meta.doctype}`, JSON.stringify(copy));
    router.push(`${docHref(meta.doctype)}/new?dup=1`);
  };
  useEffect(() => {
    if (!meta || name || params.get("dup") !== "1") return;
    const raw = sessionStorage.getItem(`dup:${meta.doctype}`);
    if (raw) { sessionStorage.removeItem(`dup:${meta.doctype}`); setDoc((d) => ({ ...(d ?? {}), ...JSON.parse(raw) })); }
  }, [meta, name, params, doc === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const amend = () => {
    if (!meta || !doc) return;
    const copy: Doc = { ...payload(), amended_from: name };
    for (const k of ["docstatus", "status"]) delete copy[k];
    sessionStorage.setItem(`dup:${meta.doctype}`, JSON.stringify(copy));
    router.push(`${docHref(meta.doctype)}/new?dup=1`);
  };

  // Ctrl/Cmd+S saves (Desk shortcut).
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (!readOnlyDoc) saveRef.current(false); } };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [readOnlyDoc]);

  if (metaErr) return <div className="page"><ErrorBox error={metaErr} /></div>;
  if (loadErr) return <div className="page"><ErrorBox error={loadErr} /></div>;
  if (!meta || !doc) return <div className="page"><Loading rows={8} /></div>;

  const createActions = meta.actions.filter((a) => a.action_type === "route_new_doc" && a.target_doctype && a.target_doctype !== meta.doctype && (!a.condition_expr || safeEval(a.condition_expr, doc)));
  const seenTargets = new Set<string>();
  const createMenu = createActions.filter((a) => !seenTargets.has(a.target_doctype) && seenTargets.add(a.target_doctype));
  const titleText = title ?? (isNew ? `New ${meta.doctype}` : String((meta.title_field && doc[meta.title_field]) || doc[titleGuess(meta)] || name));
  const shown = layout[Math.min(tab, layout.length - 1)];

  return (
    <div className="page">
      <div className="crumbs">
        <Link href={back?.href ?? docHref(meta.doctype)}><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> {back?.label ?? meta.doctype}</Link>
        {!isNew && <><span>/</span><span>{name}</span></>}
      </div>
      <div className="doc-head">
        <h1>
          {titleText}
          {!isNew && status && <Pill s={status} />}
          {isNew && <Pill s="Not Saved">Not saved</Pill>}
          {dirty && !isNew && <Pill s="Not Saved">Not saved</Pill>}
        </h1>
        <div className="head-actions">
          {!isNew && createMenu.length > 0 && ds === 1 && (
            <Menu label={<>Create <ChevronDown size={15} /></>} align="right">
              {(close) => createMenu.map((a) => (
                <Link key={a.target_doctype} className="menu-item" onClick={close} href={`${docHref(a.target_doctype)}/new?from_doctype=${encodeURIComponent(meta.doctype)}&from_name=${encodeURIComponent(name!)}`}>{a.target_doctype}</Link>
              ))}
            </Menu>
          )}
          {!isNew && (
            <Menu label={<MoreHorizontal size={18} />} className="btn" align="right">
              {(close) => (
                <>
                  <button className="menu-item" onClick={() => { close(); duplicate(); }}><Copy size={15} /> Duplicate</button>
                  <Link className="menu-item" href={`/app/print/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name!)}`} target="_blank" onClick={close}><Printer size={15} /> Print</Link>
                  <button className="menu-item" onClick={() => { close(); navigator.clipboard.writeText(location.href); toast("Link copied"); }}><Copy size={15} /> Copy link</button>
                  <button className="menu-item" onClick={async () => { close(); await api("/api/favorites", { method: "POST", json: { label: `${meta.doctype} ${name}`, href: location.pathname } }); invalidate("/api/favorites"); toast("Added to favorites"); }}><Star size={15} /> Add to favorites</button>
                  {ds === 2 && meta.is_submittable && <button className="menu-item" onClick={() => { close(); amend(); }}><Pencil size={15} /> Amend</button>}
                  {ds !== 1 && <><div className="menu-sep" /><button className="menu-item" style={{ color: "var(--red)" }} onClick={() => { close(); del(); }}><Trash2 size={15} /> Delete</button></>}
                </>
              )}
            </Menu>
          )}
          {ds === 0 && <button className={`btn ${meta.is_submittable && !isNew && !dirty ? "" : "primary"}`} disabled={!!busy} onClick={() => save(false)}>{busy === "save" ? "Saving…" : "Save"}</button>}
          {ds === 0 && meta.is_submittable && (isNew || dirty) && <button className="btn primary" disabled={!!busy} onClick={() => save(true)}>{busy === "submit" ? "Submitting…" : "Save and submit"}</button>}
          {ds === 0 && meta.is_submittable && !isNew && !dirty && <button className="btn primary" disabled={!!busy} onClick={() => lifecycle("submit")}>{busy === "submit" ? "Submitting…" : "Submit"}</button>}
          {ds === 1 && meta.is_submittable && <button className="btn danger" disabled={!!busy} onClick={() => lifecycle("cancel")}>{busy === "cancel" ? "Cancelling…" : "Cancel"}</button>}
          {ds === 2 && <button className="btn primary" onClick={amend}>Amend</button>}
        </div>
      </div>
      {saveErr && <div className="alert error mb16" role="alert">{saveErr}</div>}
      {ds === 1 && <div className="alert info mb16">This document is submitted. Cancel it to make changes.</div>}
      {ds === 2 && <div className="alert warn mb16">This document is cancelled. Amend it to create a corrected copy.</div>}
      {renderHeader?.({ doc, meta })}
      <div className={hideSidebar ? "" : "form-shell"}>
        <div className="form-card">
          {layout.length > 1 && (
            <div className="form-tabs" role="tablist">
              {layout.map((t, i) => {
                const hasErr = t.sections.some((s) => s.columns.flat().some((f) => invalid.has(f.fieldname)));
                return <button key={t.key} role="tab" className="tab" aria-selected={i === tab} onClick={() => setTab(i)} style={hasErr ? { color: "var(--red)" } : undefined}>{t.label}</button>;
              })}
            </div>
          )}
          {shown?.sections.map((s) => (
            <SectionView key={s.key} s={s} doc={doc} meta={meta} state={state} set={set} invalid={invalid} readOnlyDoc={readOnlyDoc} />
          ))}
        </div>
        {!hideSidebar && <FormSidebar meta={meta} doc={doc} name={name} history={history} />}
      </div>
    </div>
  );
}

function titleGuess(meta: Meta) {
  const cands = [`${meta.table}_name`, "title", "full_name", "subject", "customer_name", "supplier_name", "item_name", "employee_name", "lead_name", "first_name"];
  return cands.find((c) => meta.fields.some((f) => f.fieldname === c)) ?? "name";
}

function safeEval(expr: string, doc: Doc) {
  try { return evalCondition(expr.startsWith("eval:") ? expr : `eval:${expr}`, doc); } catch { return true; }
}

function SectionView({ s, doc, meta, state, set, invalid, readOnlyDoc }: { s: Section; doc: Doc; meta: Meta; state: ReturnType<typeof useFieldState>; set: (f: string, v: unknown) => void; invalid: Set<string>; readOnlyDoc: boolean }) {
  const [open, setOpen] = useState(!s.collapsible || s.columns.flat().some((f) => !isEmpty(doc[f.fieldname]) && f.fieldtype !== "Check" && f.fieldtype !== "Table"));
  if (s.depends_on && !evalCondition(s.depends_on, doc)) return null;
  const cols = s.columns.map((c) => c.filter((f) => state(f).visible));
  if (!cols.some((c) => c.length)) return null;
  const wide = cols.length === 1 && cols[0].some((f) => f.fieldtype === "Table");
  return (
    <section className="form-section">
      {(s.label || s.collapsible) && (
        <button type="button" className={`sec-head ${s.collapsible ? "collapsible" : ""}`} aria-expanded={open} onClick={() => s.collapsible && setOpen((o) => !o)}>
          <h3>{s.label || "More"}</h3>
          {s.collapsible && (open ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
        </button>
      )}
      {open && (
        <div className="form-columns" style={{ ["--cols" as string]: wide ? 1 : Math.min(cols.filter((c) => c.length).length, 3) }}>
          {cols.filter((c) => c.length).map((c, i) => (
            <div className="form-col" key={i}>
              {c.map((f) => <FieldRow key={f.fieldname} f={f} doc={doc} meta={meta} st={state(f)} set={set} invalid={invalid.has(f.fieldname)} readOnlyDoc={readOnlyDoc} />)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function FieldRow({ f, doc, st, set, invalid, readOnlyDoc }: { f: Field; doc: Doc; meta: Meta; st: { visible: boolean; reqd: boolean; ro: boolean }; set: (f: string, v: unknown) => void; invalid: boolean; readOnlyDoc: boolean }) {
  const id = `f-${f.fieldname}`;
  const ro = st.ro || readOnlyDoc;
  if (f.fieldtype === "Table" || f.fieldtype === "Table MultiSelect") {
    return <ChildTable f={f} rows={(doc[f.fieldname] as Doc[]) ?? []} onChange={(rows) => set(f.fieldname, rows)} readOnly={ro} invalid={invalid} reqd={st.reqd} />;
  }
  if (ro && f.fieldtype !== "Check" && isEmpty(doc[f.fieldname]) && readOnlyDoc) {
    return null;
  }
  return (
    <div className="field">
      {f.fieldtype !== "Check" && <label htmlFor={id}>{labelOf(f)}{st.reqd && !ro && <span className="req">*</span>}</label>}
      <Control id={id} f={f} value={doc[f.fieldname]} doc={doc} readOnly={ro} invalid={invalid} onChange={(v) => set(f.fieldname, v)} />
      {f.description && <span className="desc">{f.description}</span>}
      {invalid && <span className="err">{labelOf(f)} is required</span>}
    </div>
  );
}

// ── Child table grid (Frappe "Table" field) ─────────────────────────────
export function ChildTable({ f, rows, onChange, readOnly, invalid, reqd }: { f: Field; rows: Doc[]; onChange: (rows: Doc[]) => void; readOnly?: boolean; invalid?: boolean; reqd?: boolean }) {
  const { data: meta } = useMeta(f.options);
  const [edit, setEdit] = useState<number | null>(null);
  const cols = useMemo(() => {
    if (!meta) return [];
    const data = meta.fields.filter((x) => !NO_VALUE.has(x.fieldtype) && !x.hidden);
    let c = data.filter((x) => x.in_list_view);
    if (c.length === 0) c = data.filter((x) => x.reqd).concat(data.filter((x) => !x.reqd)).slice(0, 5);
    return c.slice(0, 7);
  }, [meta]);
  const update = (i: number, patch: Doc) => {
    const next = rows.map((r, j) => (j === i ? recalcRow({ ...r, ...patch }) : r));
    onChange(next);
  };
  const add = () => onChange([...rows, recalcRow(meta ? defaultsFor(meta) : {})]);
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const fetchFor = async (i: number, fieldname: string, v: unknown) => {
    if (!meta) return;
    const patch = await applyFetchFrom(meta, { ...rows[i], [fieldname]: v }, fieldname);
    if (Object.keys(patch).length) onChange(rows.map((r, j) => (j === i ? recalcRow({ ...r, [fieldname]: v, ...patch, ...(patch.standard_rate !== undefined && !r.rate ? { rate: patch.standard_rate } : {}) }) : r)));
  };
  return (
    <div className="field" style={{ gridColumn: "1 / -1" }}>
      <div className="field-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{labelOf(f)}{reqd && <span className="req">*</span>}</span>
        <span className="muted small">{rows.length} row{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div className="table-wrap" style={{ borderColor: invalid ? "var(--red)" : undefined }}>
        {!meta ? <Loading rows={2} /> : (
          <table className="grid-tbl">
            <thead>
              <tr>
                <th className="c">#</th>
                {cols.map((c) => <th key={c.fieldname} className={NUMERIC.has(c.fieldtype) ? "r" : ""}>{labelOf(c)}{c.reqd && <span className="req" style={{ color: "var(--red)" }}>*</span>}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={cols.length + 2} className="muted c" style={{ padding: 16 }}>No rows</td></tr>}
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="idx">{i + 1}</td>
                  {cols.map((c) => (
                    <td key={c.fieldname} style={{ minWidth: c.fieldtype === "Link" ? 180 : c.fieldtype === "Check" ? 50 : 110 }}>
                      {readOnly ? <div style={{ padding: "8px 6px" }} className={NUMERIC.has(c.fieldtype) ? "r" : ""}><DisplayValue f={c} v={r[c.fieldname]} /></div> : (
                        <Control f={c} compact value={r[c.fieldname]} doc={r} readOnly={c.read_only} onChange={(v) => { update(i, { [c.fieldname]: v }); if (c.fieldtype === "Link") fetchFor(i, c.fieldname, v); }} />
                      )}
                    </td>
                  ))}
                  <td className="act">
                    <button type="button" className="icon-btn" aria-label={`Edit row ${i + 1}`} title="Edit all fields" onClick={() => setEdit(i)}><Pencil size={14} /></button>
                    {!readOnly && <button type="button" className="icon-btn" aria-label={`Delete row ${i + 1}`} title="Delete row" onClick={() => remove(i)}><Trash2 size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {!readOnly && (
        <div className="row-flex" style={{ gap: 8, marginTop: 8 }}>
          <button type="button" className="btn sm" onClick={add}><Plus size={14} /> Add row</button>
          {rows.length > 0 && <button type="button" className="btn sm ghost" onClick={() => onChange([])}>Clear all lines</button>}
        </div>
      )}
      {edit !== null && meta && rows[edit] && (
        <Drawer title={`${labelOf(f)} · Row ${edit + 1}`} onClose={() => setEdit(null)} wide
          footer={<>{!readOnly && <><button className="btn" onClick={() => move(edit, -1)} disabled={edit === 0}>Move up</button><button className="btn" onClick={() => move(edit, 1)} disabled={edit === rows.length - 1}>Move down</button></>}<span className="spacer" /><button className="btn primary" onClick={() => setEdit(null)}>Done</button></>}>
          <ChildRowForm meta={meta} row={rows[edit]} readOnly={readOnly} onChange={(patch, changed) => { update(edit, patch); if (changed) fetchFor(edit, changed, patch[changed]); }} />
        </Drawer>
      )}
    </div>
  );
}

/** Line arithmetic the server also does: amount = qty × rate (cents). */
function recalcRow(r: Doc): Doc {
  const out = { ...r };
  if ("qty" in out || "rate" in out) {
    const qty = Number(out.qty ?? 0), rate = Number(out.rate ?? 0);
    if (out.qty !== undefined && out.rate !== undefined) out.amount = Math.round(qty * rate);
  }
  return out;
}

function ChildRowForm({ meta, row, onChange, readOnly }: { meta: Meta; row: Doc; onChange: (patch: Doc, changed?: string) => void; readOnly?: boolean }) {
  const layout = useMemo(() => buildLayout(meta.fields), [meta]);
  const state = useFieldState(meta, row);
  return (
    <div className="stack">
      {layout.flatMap((t) => t.sections).map((s) => {
        if (s.depends_on && !evalCondition(s.depends_on, row)) return null;
        const fs = s.columns.flat().filter((f) => state(f).visible && f.fieldtype !== "Table");
        if (!fs.length) return null;
        return (
          <Fragment key={s.key}>
            {s.label && <h4 style={{ margin: "8px 0 0", fontSize: 13, textTransform: "uppercase", color: "var(--text-2)" }}>{s.label}</h4>}
            {fs.map((f) => {
              const st = state(f);
              return (
                <div className="field" key={f.fieldname}>
                  {f.fieldtype !== "Check" && <label htmlFor={`cr-${f.fieldname}`}>{labelOf(f)}{st.reqd && <span className="req">*</span>}</label>}
                  <Control id={`cr-${f.fieldname}`} f={f} value={row[f.fieldname]} doc={row} readOnly={readOnly || st.ro} onChange={(v) => onChange({ [f.fieldname]: v }, f.fieldtype === "Link" ? f.fieldname : undefined)} />
                </div>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

// ── Right sidebar: connections, attachments, comments, activity ─────────
function FormSidebar({ meta, doc, name, history }: { meta: Meta; doc: Doc; name: string | null; history: { action: string; actor: string; created_at: string }[] }) {
  const [conns, setConns] = useState<{ link_doctype: string; link_fieldname: string; link_group: string; count: number }[]>([]);
  const [comments, setComments] = useState<{ id: string; owner: string; content: string; created_at: string }[]>([]);
  const [files, setFiles] = useState<{ id: string; file_name: string; url: string }[]>([]);
  const [text, setText] = useState("");
  const toast = useToast();
  const load = useCallback(() => {
    if (!name) return;
    api<{ connections: typeof conns }>(`/api/doc/${encodeURIComponent(meta.doctype)}/${encodeURIComponent(name)}/connections`).then((r) => setConns(r.connections)).catch(() => {});
    api<{ comments: typeof comments }>(`/api/comments?doctype=${encodeURIComponent(meta.doctype)}&name=${encodeURIComponent(name)}`).then((r) => setComments(r.comments)).catch(() => {});
    api<{ files: typeof files }>(`/api/files?doctype=${encodeURIComponent(meta.doctype)}&docname=${encodeURIComponent(name)}`).then((r) => setFiles(r.files)).catch(() => {});
  }, [meta.doctype, name]);
  useEffect(load, [load]);
  if (!name) {
    return (
      <aside className="stack">
        <div className="card card-pad small muted">Save this {meta.doctype.toLowerCase()} to add attachments, comments and see related records.</div>
      </aside>
    );
  }
  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file); fd.append("doctype", meta.doctype); fd.append("docname", name);
    const r = await fetch("/api/files", { method: "POST", body: fd, headers: { "x-workspace": localStorage.getItem("ws") || "" } });
    if (!r.ok) toast((await r.json()).error, "error"); else { toast("Attached"); load(); }
  };
  const groups = new Map<string, typeof conns>();
  for (const c of conns) { if (!groups.has(c.link_group || "Related")) groups.set(c.link_group || "Related", []); groups.get(c.link_group || "Related")!.push(c); }
  return (
    <aside className="stack">
      <div className="card card-pad">
        <h3 className="card-title mb8">Details</h3>
        <dl className="kv">
          <dt>Status</dt><dd><Pill s={docStatus(doc)} /></dd>
          <dt>Created</dt><dd>{fmtDate(doc.creation)}</dd>
          <dt>Modified</dt><dd>{ago(doc.modified)}</dd>
          <dt>Owner</dt><dd>{String(doc.owner ?? "—")}</dd>
        </dl>
      </div>
      {conns.length > 0 && (
        <div className="card card-pad">
          <h3 className="card-title mb8">Connections</h3>
          {[...groups.entries()].map(([g, list]) => (
            <div key={g} className="mb8">
              <div className="small muted mb8">{g}</div>
              <div className="stack" style={{ gap: 6 }}>
                {list.map((c) => (
                  <div key={c.link_doctype + c.link_fieldname} className="row-flex" style={{ gap: 6 }}>
                    <Link className="conn" style={{ flex: 1 }} href={`${docHref(c.link_doctype)}?${c.link_fieldname}=${encodeURIComponent(name)}`}>
                      <span>{c.link_doctype}</span>{c.count > 0 && <span className="n">{c.count}</span>}
                    </Link>
                    <Link className="icon-btn" aria-label={`New ${c.link_doctype}`} title={`New ${c.link_doctype}`} href={`${docHref(c.link_doctype)}/new?${c.link_fieldname}=${encodeURIComponent(name)}`}><Plus size={14} /></Link>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="card card-pad">
        <div className="card-head" style={{ marginBottom: 8 }}>
          <h3 className="card-title">Attachments</h3>
          <label className="icon-btn" aria-label="Attach a file" title="Attach a file"><Paperclip size={15} /><input type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
        </div>
        {files.length === 0 ? <div className="small muted">No attachments</div> : files.map((f) => <div key={f.id} className="small"><a href={f.url} target="_blank" rel="noreferrer">{f.file_name}</a></div>)}
      </div>
      <div className="card card-pad">
        <h3 className="card-title mb8"><MessageSquare size={13} style={{ verticalAlign: -2 }} /> Comments</h3>
        <textarea className="textarea" rows={2} placeholder="Add a comment" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn sm" style={{ marginTop: 8 }} disabled={!text.trim()} onClick={async () => { await api("/api/comments", { method: "POST", json: { doctype: meta.doctype, name, content: text } }); setText(""); load(); }}>Comment</button>
        <ul className="timeline" style={{ marginTop: 12 }}>
          {comments.map((c) => (
            <li key={c.id}><div><span className="avatar" style={{ width: 20, height: 20, fontSize: 10, display: "inline-flex", marginRight: 6 }}>{initials(c.owner)}</span><b>{c.owner}</b></div><div>{c.content}</div><div className="when">{ago(c.created_at)}</div></li>
          ))}
          {history.map((h, i) => (
            <li key={`h${i}`}><div><b>{h.actor}</b> {h.action === "create" ? "created this" : h.action === "update" ? "edited this" : h.action === "submit" ? "submitted this" : h.action === "cancel" ? "cancelled this" : h.action.replace(/_/g, " ")}</div><div className="when">{ago(h.created_at)}</div></li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
