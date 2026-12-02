"use client";
// Desk controls — one React control per Frappe fieldtype, driven by the
// DocField metadata from /api/meta. Currency values are integer cents.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Plus, Search, X, Paperclip, MapPin } from "lucide-react";
import { api, useApi, toDollars, toCents, money, fmtDate, Modal, useToast } from "@/components/ui";
import { docHref } from "@/nav";

export type Field = {
  fieldname: string; label: string; fieldtype: string; options: string; reqd: boolean; in_list_view: boolean; idx: number;
  depends_on: string; mandatory_depends_on: string; read_only_depends_on: string; fetch_from: string; fetch_if_empty?: boolean;
  default_value: string; description: string; hidden: boolean; read_only: boolean; in_standard_filter: boolean; collapsible: boolean;
  bold?: boolean;
};
export type Meta = {
  doctype: string; table: string; module: string; autoname: string; is_submittable: boolean; is_virtual: boolean; is_tree: boolean;
  title_field: string; search_fields: string; fields: Field[]; list_view: string[];
  actions: { label: string; button_group: string; action_type: string; target_doctype: string; condition_expr: string; handler: string }[];
  links: { link_doctype: string; link_fieldname: string; link_group: string }[];
};
export type Doc = Record<string, unknown>;

export const LAYOUT = new Set(["Section Break", "Column Break", "Tab Break", "HTML", "Button", "Fold", "Heading", "Image"]);
export const NO_VALUE = new Set([...LAYOUT, "Table", "Table MultiSelect"]);
export const NUMERIC = new Set(["Int", "Float", "Currency", "Percent", "Duration", "Rating"]);

export function useMeta(doctype: string | null) {
  return useApi<Meta>(doctype ? `/api/meta/${encodeURIComponent(doctype)}` : null);
}

/** Frappe stores "label" = fieldname when there is no label; prettify it. */
export function labelOf(f: Pick<Field, "label" | "fieldname">) {
  if (f.label && f.label !== f.fieldname) return f.label;
  return f.fieldname.replace(/_(section|break|column|tab)$/, "").replace(/^(sb|cb|section|column)_?\d*_?/, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

export function selectOptions(options: string) {
  return (options ?? "").split("\n").map((s) => s.trim()).filter((s, i, a) => s !== "" || i === 0 ? a.length > 0 : false);
}

export function isEmpty(v: unknown) {
  return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
}

/** Read-only display of any value. */
export function DisplayValue({ f, v }: { f: Pick<Field, "fieldtype" | "options">; v: unknown }) {
  if (isEmpty(v)) return <span className="muted">—</span>;
  switch (f.fieldtype) {
    case "Currency": return <span className="num">{money(v)}</span>;
    case "Percent": return <span>{Number(v)}%</span>;
    case "Check": return <span>{v ? "Yes" : "No"}</span>;
    case "Date": return <span>{fmtDate(v)}</span>;
    case "Datetime": return <span>{new Date(String(v)).toLocaleString()}</span>;
    case "Link": return <Link href={docHref(f.options, String(v))}>{String(v)}</Link>;
    case "Int": case "Float": return <span className="num">{Number(v).toLocaleString()}</span>;
    case "Attach": case "Attach Image": return <a href={String(v)} target="_blank" rel="noreferrer">{String(v).split("/").pop()}</a>;
    case "Select": return <span>{optLabel(String(v))}</span>;
    case "MultiSelectList": return <span>{(Array.isArray(v) ? v : String(v).split(",")).map((x) => optLabel(String(x))).join(", ")}</span>;
    default: return <span>{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>;
  }
}

type CtlProps = { f: Field; value: unknown; onChange: (v: unknown) => void; readOnly?: boolean; invalid?: boolean; doc?: Doc; id?: string; compact?: boolean; linkFilters?: Record<string, string> };

// snake_case option values (single_family) read as words (Single Family);
// the stored value is unchanged.
export const optLabel = (o: string) => (/^[a-z0-9]+(_[a-z0-9]+)+$|^[a-z]+$/.test(o) ? o.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : o);

export function Control(p: CtlProps) {
  const { f, value, onChange, readOnly, invalid, id } = p;
  const cls = `input ${invalid ? "invalid" : ""}`;
  switch (f.fieldtype) {
    case "Link":
      return <LinkControl {...p} doctype={f.options} />;
    case "Dynamic Link":
      return <LinkControl {...p} doctype={String(p.doc?.[f.options] ?? "")} />;
    case "Select": {
      const opts = (f.options ?? "").split("\n");
      return (
        <select id={id} className={`select ${invalid ? "invalid" : ""}`} value={String(value ?? "")} disabled={readOnly} onChange={(e) => onChange(e.target.value)}>
          {!opts.includes("") && <option value="">Select</option>}
          {opts.map((o) => <option key={o} value={o}>{o ? optLabel(o) : "—"}</option>)}
        </select>
      );
    }
    case "MultiSelectList": {
      const opts = (f.options ?? "").split("\n").filter(Boolean);
      const cur = new Set(Array.isArray(value) ? (value as string[]) : String(value ?? "").split(",").filter(Boolean));
      return (
        <div className="multi-chips" role="group" aria-label={labelOf(f)}>
          {opts.map((o) => (
            <label key={o} className={`chip-check ${cur.has(o) ? "on" : ""}`}>
              <input type="checkbox" checked={cur.has(o)} disabled={readOnly}
                onChange={(e) => { const n = new Set(cur); if (e.target.checked) n.add(o); else n.delete(o); onChange([...n]); }} />
              {optLabel(o)}
            </label>
          ))}
        </div>
      );
    }
    case "Check":
      return (
        <label className="check">
          <input id={id} type="checkbox" checked={Boolean(value) && value !== "0"} disabled={readOnly} onChange={(e) => onChange(e.target.checked ? 1 : 0)} />
          {!p.compact && labelOf(f)}
        </label>
      );
    case "Currency":
      return <CurrencyInput id={id} cls={cls} value={value} onChange={onChange} readOnly={readOnly} />;
    case "Int": case "Float": case "Percent": case "Duration": case "Rating":
      return <input id={id} className={`${cls} num`} type="number" step={f.fieldtype === "Int" ? 1 : "any"} value={value === null || value === undefined ? "" : String(value)} readOnly={readOnly}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "Date":
      return <input id={id} className={cls} type="date" value={String(value ?? "").slice(0, 10)} readOnly={readOnly} onChange={(e) => onChange(e.target.value || null)} />;
    case "Datetime":
      return <input id={id} className={cls} type="datetime-local" value={String(value ?? "").slice(0, 16)} readOnly={readOnly} onChange={(e) => onChange(e.target.value || null)} />;
    case "Time":
      return <input id={id} className={cls} type="time" value={String(value ?? "").slice(0, 8)} readOnly={readOnly} onChange={(e) => onChange(e.target.value || null)} />;
    case "Small Text": case "Text": case "Long Text": case "Text Editor": case "Code": case "Markdown Editor": case "HTML Editor": case "JSON":
      return <textarea id={id} className={`textarea ${invalid ? "invalid" : ""}`} rows={p.compact ? 1 : f.fieldtype === "Small Text" ? 3 : 6} value={value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}
        readOnly={readOnly} onChange={(e) => onChange(e.target.value)} style={{ fontFamily: f.fieldtype === "Code" || f.fieldtype === "JSON" ? "var(--mono)" : undefined }} />;
    case "Password":
      return <input id={id} className={cls} type="password" autoComplete="new-password" value={String(value ?? "")} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />;
    case "Color":
      return <div className="row-flex"><input type="color" value={String(value || "#000000")} disabled={readOnly} onChange={(e) => onChange(e.target.value)} style={{ width: 40, height: 36, border: 0 }} /><input id={id} className={cls} value={String(value ?? "")} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} /></div>;
    case "Attach": case "Attach Image": case "Signature":
      return <AttachControl id={id} value={value} onChange={onChange} readOnly={readOnly} image={f.fieldtype === "Attach Image"} />;
    case "Geolocation":
      return <GeoControl value={value} onChange={onChange} readOnly={readOnly} />;
    case "Read Only":
      return <div className="input" style={{ display: "flex", alignItems: "center", background: "var(--surface-2)" }}><DisplayValue f={f} v={value} /></div>;
    default: {
      const type = f.options === "Email" ? "email" : f.options === "Phone" || f.fieldtype === "Phone" ? "tel" : f.options === "URL" ? "url" : "text";
      return <input id={id} className={cls} type={type} value={value === null || value === undefined ? "" : String(value)} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />;
    }
  }
}

export function CurrencyInput({ id, cls = "input", value, onChange, readOnly, placeholder }: { id?: string; cls?: string; value: unknown; onChange: (cents: number | null) => void; readOnly?: boolean; placeholder?: string }) {
  const [text, setText] = useState(toDollars(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === null || value === undefined || value === "" ? "" : Number(toDollars(value)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }, [value]);
  return (
    <input id={id} className={`${cls} num`} inputMode="decimal" value={text} readOnly={readOnly} placeholder={placeholder ?? "0.00"}
      onFocus={() => { focused.current = true; setText(toDollars(value)); }}
      onBlur={() => { focused.current = false; const c = text.trim() === "" ? null : toCents(text); onChange(c); setText(c === null ? "" : Number(toDollars(c)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })); }}
      onChange={(e) => { setText(e.target.value); const t = e.target.value.trim(); onChange(t === "" ? null : toCents(t)); }} />
  );
}

/** Link combobox: async search via /api/lookup, "+ Add new" quick create. */
export function LinkControl({ f, value, onChange, readOnly, invalid, id, doctype, linkFilters, placeholder }: CtlProps & { doctype: string; placeholder?: string }) {
  const [q, setQ] = useState<string | null>(null);
  const [rows, setRows] = useState<Doc[]>([]);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const [quick, setQuick] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const filterQs = useMemo(() => Object.entries(linkFilters ?? {}).map(([k, v]) => `&f_${k}=${encodeURIComponent(v)}`).join(""), [linkFilters]);
  useEffect(() => {
    if (!open || !doctype) return;
    const t = setTimeout(() => {
      api<{ rows: Doc[] }>(`/api/lookup?doctype=${encodeURIComponent(doctype)}&q=${encodeURIComponent(q ?? "")}${filterQs}`).then((r) => setRows(r.rows)).catch(() => setRows([]));
    }, 150);
    return () => clearTimeout(t);
  }, [q, open, doctype, filterQs]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(false); setQ(null); } };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const pick = (name: string) => { onChange(name); setOpen(false); setQ(null); };
  const sub = (r: Doc) => Object.entries(r).filter(([k, v]) => k !== "name" && v && typeof v !== "object").map(([, v]) => String(v)).filter((v) => v !== r.name).slice(0, 2).join(" · ");
  if (readOnly) {
    return <div className="input" style={{ display: "flex", alignItems: "center", background: "var(--surface-2)" }}>{value ? <Link href={docHref(doctype, String(value))}>{String(value)}</Link> : <span className="muted">—</span>}</div>;
  }
  const items = rows;
  return (
    <div className="combo" ref={box}>
      <div style={{ position: "relative" }}>
        <input id={id} role="combobox" aria-expanded={open} aria-autocomplete="list" className={`input ${invalid ? "invalid" : ""}`} placeholder={placeholder ?? (doctype ? `Select ${doctype}` : "Select type first")} disabled={!doctype}
          value={q ?? String(value ?? "")} style={{ paddingRight: value ? 52 : 30 }}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setSel(0); if (e.target.value === "") onChange(null); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === "Enter" && open) { e.preventDefault(); if (sel === 0) setQuick(q ?? ""); else if (items[sel - 1]) pick(String(items[sel - 1].name)); }
            else if (e.key === "Escape") { setOpen(false); setQ(null); }
          }} />
        <span style={{ position: "absolute", right: 8, top: 9, display: "flex", gap: 4, color: "var(--muted)" }}>
          {value ? <Link href={docHref(doctype, String(value))} target="_blank" aria-label={`Open ${value}`} title="Open"><ExternalLink size={15} /></Link> : <Search size={15} />}
        </span>
      </div>
      {open && doctype && (
        <div className="combo-list" role="listbox">
          <div role="option" aria-selected={sel === 0} className="combo-opt add" onMouseDown={(e) => { e.preventDefault(); setQuick(q ?? ""); setOpen(false); }}>
            <span><Plus size={13} style={{ verticalAlign: -2 }} /> Add new {doctype.toLowerCase()}</span>
          </div>
          {items.length === 0 && <div className="combo-empty">No {doctype} found{q ? ` for "${q}"` : ""}.</div>}
          {items.map((r, i) => (
            <div key={String(r.name)} role="option" aria-selected={sel === i + 1} className="combo-opt" onMouseDown={(e) => { e.preventDefault(); pick(String(r.name)); }} onMouseEnter={() => setSel(i + 1)}>
              <span>{String(r.name)}</span><span className="sub">{sub(r)}</span>
            </div>
          ))}
        </div>
      )}
      {quick !== null && <QuickCreate doctype={doctype} seed={quick} onClose={() => setQuick(null)} onCreated={(n) => { setQuick(null); pick(n); }} />}
    </div>
  );
}

/** Frappe "quick entry": a modal with only the required + bold fields. */
export function QuickCreate({ doctype, seed, onClose, onCreated }: { doctype: string; seed?: string; onClose: () => void; onCreated: (name: string) => void }) {
  const { data: meta } = useMeta(doctype);
  const toast = useToast();
  const [doc, setDoc] = useState<Doc>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fields = useMemo(() => {
    if (!meta) return [];
    const data = meta.fields.filter((f) => !NO_VALUE.has(f.fieldtype) && !f.hidden && !f.read_only && f.fieldname !== "naming_series");
    let pick = data.filter((f) => f.reqd || f.bold);
    if (meta.title_field) pick = [...data.filter((f) => f.fieldname === meta.title_field), ...pick.filter((f) => f.fieldname !== meta.title_field)];
    if (pick.length === 0) pick = data.slice(0, 4);
    return pick.slice(0, 10);
  }, [meta]);
  useEffect(() => {
    if (!meta || !seed) return;
    const first = fields.find((f) => ["Data", "Small Text"].includes(f.fieldtype));
    if (first) setDoc((d) => ({ ...d, [first.fieldname]: seed }));
  }, [meta, seed, fields]);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ doc: Doc }>(`/api/doc/${encodeURIComponent(doctype)}`, { method: "POST", json: doc });
      toast(`${doctype} ${r.doc.name} created`);
      onCreated(String(r.doc.name));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`New ${doctype}`} onClose={onClose}
      footer={<><Link className="btn ghost" href={`${docHref(doctype)}/new`} target="_blank">Full form</Link><span className="spacer" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></>}>
      {!meta ? <div className="spinner" /> : (
        <div className="stack">
          {err && <div className="alert error">{err}</div>}
          {fields.map((f) => (
            <div className="field" key={f.fieldname}>
              {f.fieldtype !== "Check" && <label htmlFor={`qc-${f.fieldname}`}>{labelOf(f)}{f.reqd && <span className="req">*</span>}</label>}
              <Control id={`qc-${f.fieldname}`} f={f} value={doc[f.fieldname]} doc={doc} onChange={(v) => setDoc((d) => ({ ...d, [f.fieldname]: v }))} />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function AttachControl({ id, value, onChange, readOnly, image }: { id?: string; value: unknown; onChange: (v: unknown) => void; readOnly?: boolean; image?: boolean }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/files", { method: "POST", body: fd, headers: { "x-workspace": localStorage.getItem("ws") || "" } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      onChange(j.url);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="row-flex" style={{ gap: 8 }}>
      {value ? (
        <>
          {image && <img src={String(value)} alt="" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 4 }} />}
          <a href={String(value)} target="_blank" rel="noreferrer" className="small" style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{String(value).split("/").pop()}</a>
          {!readOnly && <button type="button" className="icon-btn" aria-label="Remove file" onClick={() => onChange(null)}><X size={15} /></button>}
        </>
      ) : readOnly ? <span className="muted">—</span> : (
        <label className="btn sm" htmlFor={id}><Paperclip size={14} /> {busy ? "Uploading…" : "Attach"}<input id={id} type="file" hidden accept={image ? "image/*" : undefined} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
      )}
    </div>
  );
}

function GeoControl({ value, onChange, readOnly }: { value: unknown; onChange: (v: unknown) => void; readOnly?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ label: string; lat: number; lon: number }[]>([]);
  useEffect(() => {
    if (q.length < 3) { setHits([]); return; }
    const t = setTimeout(() => api<{ results: { label: string; lat: number; lon: number }[] }>(`/api/geo/geocode?text=${encodeURIComponent(q)}&mode=autocomplete`).then((r) => setHits(r.results ?? [])).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  let coords = "";
  try {
    const g = typeof value === "string" ? JSON.parse(value) : value;
    const c = (g as { features?: { geometry: { coordinates: number[] } }[] })?.features?.[0]?.geometry?.coordinates;
    if (c) coords = `${c[1].toFixed(5)}, ${c[0].toFixed(5)}`;
  } catch { /* empty */ }
  return (
    <div className="combo">
      <div className="row-flex" style={{ gap: 6 }}><MapPin size={15} color="var(--muted)" /><span className="small">{coords || "No location"}</span></div>
      {!readOnly && <input className="input" style={{ marginTop: 6 }} placeholder="Search an address" value={q} onChange={(e) => setQ(e.target.value)} />}
      {hits.length > 0 && (
        <div className="combo-list">
          {hits.map((h, i) => (
            <div key={i} className="combo-opt" onMouseDown={() => { onChange(JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { label: h.label }, geometry: { type: "Point", coordinates: [h.lon, h.lat] } }] })); setQ(""); setHits([]); }}>{h.label}</div>
          ))}
        </div>
      )}
    </div>
  );
}
