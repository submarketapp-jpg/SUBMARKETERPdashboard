// app/frappe/doctype/[name]/page.tsx — the DocType screen: what Frappe
// Desk would render for this DocType, screen by screen — the form preview
// (same layout logic the live form uses: tabs, collapsible section cards,
// column grids, field stubs labeled by fieldtype), the button groups Desk
// defines for it (app_docaction), the connection pills (app_doclink), and
// the behavior panels (controller hooks, whitelisted methods, hooks.py
// doc_events, client scripts). The raw field table stays, collapsed —
// data is never subtracted.
"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/client";
import type { DocField, DocAction, DocLink, DocScript, DocEvent } from "@/lib/meta";
import { buildLayout, type Tab } from "@/components/DocForm";

type Meta = {
  doctype: string;
  table: string;
  module: string;
  autoname: string;
  is_submittable: boolean;
  is_virtual: boolean;
  is_tree: boolean;
  default_view: string;
  title_field: string;
  search_fields: string;
  fields: DocField[];
  list_view: string[];
  hooks: { controller: string | null; hooks: Record<string, number>; methods: { method: string; line: number }[] };
  actions: DocAction[];
  links: DocLink[];
  scripts: DocScript[];
  doc_events: DocEvent[];
};

const LAYOUT = new Set(["Tab Break", "Section Break", "Column Break"]);

function FieldStub({ f }: { f: DocField }) {
  const req = f.reqd ? <span className="req" style={{ color: "var(--danger)" }}>*</span> : null;
  return (
    <div className="desk-field" key={f.fieldname}>
      <label>{f.label || f.fieldname} {req}</label>
      <div className="frow">
        <input
          disabled
          placeholder={
            f.fieldtype === "Select" ? (f.options.split("\n")[0] || "—")
            : f.fieldtype === "Link" ? `Search ${f.options || "…"}`
            : f.fieldtype === "Currency" ? "0.00"
            : f.fieldtype === "Check" ? undefined
            : f.fieldtype === "Table" ? `${f.options} child rows`
            : f.label || f.fieldname
          }
          style={f.fieldtype === "Check" ? { width: 14, height: 14, padding: 0 } : undefined}
        />
        {f.fieldtype === "Check" && <span className="muted small">{f.label || f.fieldname}</span>}
      </div>
      <div className="hint">
        <span className="mono">{f.fieldname}</span>
        <span>· {f.fieldtype}{f.options && !LAYOUT.has(f.fieldtype) && f.fieldtype !== "Select" ? ` → ${f.options}` : ""}</span>
        {f.depends_on && <span>· depends_on {f.depends_on}</span>}
        {f.fetch_from && <span>· fetch {f.fetch_from}</span>}
        {f.in_list_view && <span>· in list view</span>}
      </div>
    </div>
  );
}

function FormPreview({ fields }: { fields: DocField[] }) {
  const [tab, setTab] = useState<Tab | null>(null);
  const tabs = buildLayout(fields.filter((f) => !f.hidden));
  const current = tab && tabs.some((t) => t.label === tab.label) ? tab : tabs[0];
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (tabs.length === 0) return <p className="muted">No visible fields on this DocType.</p>;
  return (
    <div>
      {tabs.length > 1 && (
        <div className="tabs" role="tablist" style={{ padding: "4px 16px 0", margin: "0 -16px 12px", borderBottom: "1px solid var(--border)" }}>
          {tabs.map((t) => (
            <button key={t.label} role="tab" aria-selected={current?.label === t.label} className={current?.label === t.label ? "active" : ""} onClick={() => setTab(t)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {current?.sections.map((s, si) => {
        if (!s.label) {
          return (
            <div key={si} style={{ marginBottom: 4 }}>
              {s.columns.length === 1
                ? <div className="desk-cols cols-1">{s.columns[0].map((f) => <FieldStub key={f.fieldname} f={f} />)}</div>
                : <div className="desk-cols">{s.columns.map((col, ci) => <div key={ci} style={{ display: "contents" }}>{col.map((f) => <FieldStub key={f.fieldname} f={f} />)}</div>)}</div>}
            </div>
          );
        }
        const key = `${current.label}:${si}`;
        const isOpen = s.collapsible ? (open[key] ?? false) : true;
        return (
          <div key={si} className={`desk-section${isOpen ? " open" : ""}`} style={{ background: "var(--canvas)" }}>
            <button type="button" className="desk-section-head" aria-expanded={isOpen} onClick={s.collapsible ? () => setOpen((o) => ({ ...o, [key]: !isOpen })) : undefined} style={s.collapsible ? undefined : { cursor: "default" }}>
              <span className="s-label">{s.label}</span>
              {s.collapsible ? <span className="s-caret"><ChevronDown size={14} aria-hidden /></span> : <span className="s-hint">{s.columns.reduce((n, c) => n + c.length, 0)} fields</span>}
            </button>
            {isOpen && (
              <div className="desk-section-body">
                {s.columns.length === 1
                  ? <div className="desk-cols cols-1">{s.columns[0].map((f) => <FieldStub key={f.fieldname} f={f} />)}</div>
                  : <div className="desk-cols">{s.columns.map((col, ci) => <div key={ci} style={{ display: "contents" }}>{col.map((f) => <FieldStub key={f.fieldname} f={f} />)}</div>)}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function FrappeDocTypePage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  const dt = decodeURIComponent(name);
  const [m, setM] = useState<Meta | null>(null);
  const [error, setError] = useState("");
  const [showFields, setShowFields] = useState(false);
  const [showScripts, setShowScripts] = useState(false);

  useEffect(() => {
    api<Meta>(`/api/meta/${encodeURIComponent(dt)}`)
      .then(setM)
      .catch((e) => setError(e.message));
  }, [dt]);

  if (error) return <div className="alert error">{error}</div>;
  if (!m) return <p className="muted">Loading…</p>;

  const actionGroups = new Map<string, DocAction[]>();
  for (const a of m.actions ?? []) {
    const g = actionGroups.get(a.button_group) ?? [];
    g.push(a);
    actionGroups.set(a.button_group, g);
  }
  const wired = (m.actions ?? []).filter((a) => a.action_type === "route_new_doc" && a.target_doctype).length;
  const linkGroups = new Map<string, DocLink[]>();
  for (const l of m.links ?? []) {
    const g = linkGroups.get(l.link_group || "Related") ?? [];
    g.push(l);
    linkGroups.set(l.link_group || "Related", g);
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/frappe">← Source catalog</Link>
            <span className="sep" aria-hidden>/</span>
            <span className="cur">{m.doctype}</span>
          </div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {m.doctype}
            {m.is_virtual && <span className="badge virtual">Virtual</span>}
            {m.is_submittable && <span className="badge submitted">Submittable</span>}
            {m.is_tree && <span className="badge">Tree</span>}
          </h1>
          <div className="sub">
            Module {m.module} · table <span className="mono">{m.table}</span> · autoname{" "}
            <span className="mono">{m.autoname || "—"}</span> · {m.fields.length} fields
            {m.default_view ? ` · default view ${m.default_view}` : ""}
          </div>
        </div>
        <div className="page-actions">
          {!m.is_virtual && <Link href={`/doc/${encodeURIComponent(m.doctype)}`} className="btn primary">Open list →</Link>}
          <Link href={`/doc/${encodeURIComponent(m.doctype)}?new=1`} className="btn">+ New {m.doctype}</Link>
        </div>
      </div>

      {/* The form preview — the same layout logic the live form uses. */}
      <div className="desk-section open">
        <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
          <span className="s-label">Form preview</span>
          <span className="s-hint">rendered from app_docfield — Tab Breaks → tabs, Section Breaks → cards, Column Breaks → grids</span>
        </button>
        <div className="desk-section-body">
          {m.is_virtual ? (
            <p className="muted" style={{ margin: 0 }}>
              Virtual DocType — rows are computed by its controller ({m.hooks.controller ?? "none found in source"}), not stored. There is no form to preview.
            </p>
          ) : (
            <FormPreview fields={m.fields} />
          )}
        </div>
      </div>

      {/* The Desk button groups this DocType defines (app_docaction). */}
      {actionGroups.size > 0 && (
        <div className="desk-section open">
          <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
            <span className="s-label">Desk buttons</span>
            <span className="s-hint">{m.actions.length} from app_docaction · {wired} wired to mapped-doc creation</span>
          </button>
          <div className="desk-section-body">
            <div className="toolbar" style={{ marginBottom: 6 }}>
              {[...actionGroups.entries()].map(([group, list]) => (
                <span key={group} className="badge" title={`${list.length} buttons in the ${group} group`}>{group} ({list.length})</span>
              ))}
            </div>
            <table>
              <thead><tr><th>Group</th><th>Button</th><th>Type</th><th>Target / handler</th><th>Source</th></tr></thead>
              <tbody>
                {m.actions.map((a, i) => {
                  const isWired = a.action_type === "route_new_doc" && Boolean(a.target_doctype);
                  return (
                    <tr key={i}>
                      <td>{a.button_group}</td>
                      <td>{isWired ? (
                        <Link href={`/doc/${encodeURIComponent(a.target_doctype!)}`} className="m-item" style={{ padding: 0 }}>{a.label} <span className="tag live">→ {a.target_doctype}</span></Link>
                      ) : a.label}</td>
                      <td>{a.action_type}</td>
                      <td className="mono small" style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.target_doctype ?? a.handler}>
                        {a.target_doctype || a.handler || "—"}
                      </td>
                      <td className="small muted">{a.source_file || "doctype JSON"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* The connection pills this DocType shows (app_doclink). */}
      {linkGroups.size > 0 && (
        <div className="desk-section open">
          <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
            <span className="s-label">Connections</span>
            <span className="s-hint">{m.links.length} from app_doclink — the pills Desk shows above the form</span>
          </button>
          <div className="desk-section-body">
            {[...linkGroups.entries()].map(([group, list]) => (
              <div key={group} style={{ marginBottom: 8 }}>
                <div className="muted small" style={{ marginBottom: 4 }}>{group}</div>
                <div className="desk-pills" style={{ marginBottom: 0 }}>
                  {list.map((l) => (
                    <Link key={`${l.link_doctype}:${l.link_fieldname}`} href={`/doc/${encodeURIComponent(l.link_doctype)}`} className="desk-pill">
                      {l.link_doctype}
                      <span className="pill-count" title={`filter field: ${l.link_fieldname}`}>{l.link_fieldname || "—"}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Controller + hooks.py behavior. */}
      <div className="desk-section open">
        <button type="button" className="desk-section-head" aria-expanded="true" style={{ cursor: "default" }}>
          <span className="s-label">Controller &amp; server hooks</span>
          <span className="s-hint">{m.hooks.controller ?? "no controller found in source"}</span>
        </button>
        <div className="desk-section-body">
          <div className="grid cols-2">
            <div>
              <h3 style={{ marginTop: 0 }}>Lifecycle hooks</h3>
              {Object.keys(m.hooks.hooks).length > 0 ? (
                <div className="timeline">
                  {Object.entries(m.hooks.hooks).map(([h, line]) => (
                    <div key={h} className="tl-item">
                      <div className="tl-what">{h}<span className="tl-when">line {line}</span></div>
                    </div>
                  ))}
                </div>
              ) : <p className="muted small">No lifecycle hooks in the controller.</p>}
            </div>
            <div>
              <h3 style={{ marginTop: 0 }}>Whitelisted methods ({m.hooks.methods.length})</h3>
              {m.hooks.methods.length > 0 ? (
                <ul className="mono small" style={{ paddingLeft: 16, margin: 0 }}>
                  {m.hooks.methods.map((mm) => <li key={mm.method}>{mm.method} (line {mm.line})</li>)}
                </ul>
              ) : <p className="muted small">None in the controller.</p>}
              <h3>hooks.py doc_events ({m.doc_events.length})</h3>
              {m.doc_events.length > 0 ? (
                <ul className="mono small" style={{ paddingLeft: 16, margin: 0 }}>
                  {m.doc_events.map((e, i) => <li key={i}>{e.event} → {e.handler} ({e.app})</li>)}
                </ul>
              ) : <p className="muted small">No hooks.py registrations.</p>}
            </div>
          </div>
        </div>
      </div>

      {/* Client scripts — collapsed, but kept. */}
      {(m.scripts?.length ?? 0) > 0 && (
        <div className="desk-section">
          <button type="button" className="desk-section-head" aria-expanded={showScripts} onClick={() => setShowScripts(!showScripts)}>
            <span className="s-label">Client scripts ({m.scripts.length})</span>
            <span className="s-caret"><ChevronDown size={14} aria-hidden /></span>
          </button>
          {showScripts && (
            <div className="desk-section-body">
              <table>
                <thead><tr><th>Trigger</th><th>Event</th><th>Type</th><th>Source</th></tr></thead>
                <tbody>
                  {m.scripts.slice(0, 50).map((s, i) => (
                    <tr key={i}>
                      <td>{s.trigger_field ?? "—"}</td>
                      <td>{s.trigger_event}</td>
                      <td>{s.trigger_type}</td>
                      <td className="small muted">{s.source_file}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {m.scripts.length > 50 && <p className="muted small">…and {m.scripts.length - 50} more.</p>}
            </div>
          )}
        </div>
      )}

      {/* The original field table — collapsed, but kept. */}
      <div className="desk-section">
        <button type="button" className="desk-section-head" aria-expanded={showFields} onClick={() => setShowFields(!showFields)}>
          <span className="s-label">All fields ({m.fields.length})</span>
          <span className="s-caret"><ChevronDown size={14} aria-hidden /></span>
        </button>
        {showFields && (
          <div className="desk-section-body">
            <table>
              <thead><tr><th>Field</th><th>Fieldname</th><th>Type</th><th>Required</th><th>Options</th></tr></thead>
              <tbody>
                {m.fields.map((f) => (
                  <tr key={f.fieldname}>
                    <td>{f.label}</td>
                    <td className="mono small">{f.fieldname}</td>
                    <td>{f.fieldtype}</td>
                    <td>{f.reqd ? "Yes" : ""}</td>
                    <td className="mono small" style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.options || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
