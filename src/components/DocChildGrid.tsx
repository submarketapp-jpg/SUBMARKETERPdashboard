// components/DocChildGrid.tsx — the inline editor for a Table field.
// Rows are plain objects; the parent form sends the whole grid in the
// payload and the API replaces the child table's rows for the document.
// Money cells edit in dollars and convert to integer cents on save.
"use client";

import { useEffect, useState } from "react";
import type { DocField } from "@/lib/meta";

export default function DocChildGrid({
  field,
  childFields,
  rows,
  onChange,
  readOnly,
}: {
  field: DocField;
  childFields: DocField[];
  rows: Record<string, unknown>[];
  onChange: (rows: Record<string, unknown>[]) => void;
  readOnly?: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>[]>(rows);
  // Desk grid columns are the child DocType's in_list_view fields (Sales
  // Invoice Item: item_code, qty, rate, amount, warehouse) — not the
  // first N fields in idx order, which for most child DocTypes starts
  // with reference keys (so_detail, barcode, ...) and hides qty/rate.
  const LAYOUT = ["Section Break", "Column Break", "Tab Break", "HTML", "Button", "Heading", "Fold"];
  const inList = childFields.filter((f) => f.in_list_view && !LAYOUT.includes(f.fieldtype));
  const editable = (inList.length > 0 ? inList : childFields.filter((f) => !LAYOUT.includes(f.fieldtype))).slice(0, 8);
  const hasField = (n: string) => childFields.some((f) => f.fieldname === n);
  // Keep the draft in sync when the parent reloads rows (load/save);
  // keystrokes flow through onChange, so this never clobbers an edit.
  useEffect(() => { setDraft(rows); }, [rows]);

  const update = (next: Record<string, unknown>[]) => {
    setDraft(next);
    onChange(next);
  };
  const setCell = (i: number, fieldname: string, value: unknown) => {
    const next = draft.map((r, j) => {
      if (j !== i) return r;
      const row = { ...r, [fieldname]: value };
      // Desk child-grid recalc (app_docscript rules): qty/rate changes
      // recompute the line amount, and qty/conversion_factor recompute
      // the stock quantity. Child-table money columns are named by
      // fieldname (rate, amount — values in integer cents), not
      // rate_cents/amount_cents; those _cents names exist nowhere in
      // the schema. Only fields the child DocType actually has.
      const num = (x: unknown) => (typeof x === "number" ? x : Number(x ?? NaN));
      const qty = num(row.qty);
      if (Number.isFinite(qty)) {
        const rate = num(row.rate);
        if (Number.isFinite(rate) && hasField("amount")) row.amount = Math.round(qty * rate);
        const factor = num(row.conversion_factor);
        if (Number.isFinite(factor) && hasField("stock_qty")) row.stock_qty = qty * factor;
      }
      return row;
    });
    update(next);
  };
  const addRow = () => update([...draft, {}]);
  const removeRow = (i: number) => update(draft.filter((_, j) => j !== i));

  return (
    <div>
      <table>
        <thead>
          <tr>
            {editable.map((f) => <th key={f.fieldname}>{f.label}</th>)}
            {!readOnly && <th />}
          </tr>
        </thead>
        <tbody>
          {draft.map((row, i) => (
            <tr key={i}>
              {editable.map((f) => (
                <td key={f.fieldname}>
                  {readOnly ? (
                    <span>{f.fieldtype === "Currency" ? `$${(Number(row[f.fieldname] ?? 0) / 100).toFixed(2)}` : String(row[f.fieldname] ?? "—")}</span>
                  ) : f.fieldtype === "Check" ? (
                    <input type="checkbox" checked={Boolean(row[f.fieldname])} onChange={(e) => setCell(i, f.fieldname, e.target.checked)} />
                  ) : f.fieldtype === "Currency" ? (
                    <input
                      type="number" step="0.01" min="0"
                      value={row[f.fieldname] === undefined || row[f.fieldname] === null ? "" : Number(row[f.fieldname]) / 100}
                      onChange={(e) => setCell(i, f.fieldname, e.target.value === "" ? null : Math.round(Number(e.target.value) * 100))}
                      style={{ width: 110 }}
                      aria-label={f.label}
                    />
                  ) : (
                    <input
                      type={f.fieldtype === "Int" || f.fieldtype === "Float" ? "number" : "text"}
                      value={row[f.fieldname] === undefined || row[f.fieldname] === null ? "" : String(row[f.fieldname])}
                      onChange={(e) => setCell(i, f.fieldname, e.target.value)}
                      style={{ width: 130 }}
                      aria-label={f.label}
                    />
                  )}
                </td>
              ))}
              {!readOnly && (
                <td><button className="btn danger" onClick={() => removeRow(i)}>Remove</button></td>
              )}
            </tr>
          ))}
          {draft.length === 0 && (
            <tr><td colSpan={editable.length + 1} className="muted">No rows yet.</td></tr>
          )}
        </tbody>
      </table>
      {!readOnly && <button className="btn" onClick={addRow} style={{ marginTop: 8 }}>+ Add row</button>}
      <p className="muted small">{field.options} · {draft.length} rows</p>
    </div>
  );
}
