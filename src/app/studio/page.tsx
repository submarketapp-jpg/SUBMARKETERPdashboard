// app/studio/page.tsx — Schema Studio: add a field to any DocType.
// Adding a field is one app_docfield row, not a migration. The new field
// appears on the DocType's forms and lists immediately (the renderer reads
// app_docfield_render at request time). Fields are tenant-scoped: a row
// with this tenant's id overrides the global template for this tenant only.
"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";

const FIELDTYPES = [
  "Data", "Small Text", "Text", "Long Text", "Int", "Float", "Currency",
  "Percent", "Check", "Date", "Datetime", "Select", "Link", "Dynamic Link", "Table",
];

export default function StudioPage() {
  const [doctype, setDoctype] = useState("Item");
  const [fieldname, setFieldname] = useState("");
  const [label, setLabel] = useState("");
  const [fieldtype, setFieldtype] = useState("Data");
  const [options, setOptions] = useState("");
  const [inListView, setInListView] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!/^[a-z][a-z0-9_]*$/.test(fieldname)) {
        throw new Error("fieldname must be lowercase snake_case (e.g. hoa_monthly_cents)");
      }
      await api("/api/studio/field", {
        method: "POST",
        body: JSON.stringify({ doctype, fieldname, label: label || fieldname, fieldtype, options, in_list_view: inListView }),
      });
      setNotice(`Field ${fieldname} added to ${doctype}. It is live on the form now — no migration, no deploy.`);
      setFieldname("");
      setLabel("");
      setOptions("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1>Schema Studio</h1>
      <p className="muted">One agnostic schema serves every app: adding a field is one app_docfield row. Currency fields store integer cents.</p>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      <div className="card">
        <div className="form-grid">
          <div className="field"><label>DocType</label><input value={doctype} onChange={(e) => setDoctype(e.target.value)} placeholder="e.g. Item" /></div>
          <div className="field"><label>Fieldname (snake_case)</label><input value={fieldname} onChange={(e) => setFieldname(e.target.value)} placeholder="e.g. hoa_monthly_cents" /></div>
          <div className="field"><label>Label</label><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. HOA Monthly" /></div>
          <div className="field"><label>Field type</label>
            <select value={fieldtype} onChange={(e) => setFieldtype(e.target.value)}>
              {FIELDTYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field full"><label>Options</label><input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Select: one option per line · Link/Table: the target DocType name" /></div>
          <div className="field"><label><input type="checkbox" checked={inListView} onChange={(e) => setInListView(e.target.checked)} /> Show in list view</label></div>
        </div>
        <button className="btn primary" onClick={add} disabled={busy || !doctype || !fieldname}>{busy ? "Adding…" : "Add field"}</button>
        <p style={{ marginTop: 12 }}><Link href={`/doc/${encodeURIComponent(doctype)}`}>Open {doctype} →</Link></p>
      </div>
    </div>
  );
}
