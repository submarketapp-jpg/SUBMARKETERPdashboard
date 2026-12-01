// app/portal/saved-searches/page.tsx — saved searches (app_saved_search).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";

type Search = { id: string; name: string; doctype: string; filters: Record<string, unknown>; created_at: string };

export default function SavedSearchesPage() {
  const [searches, setSearches] = useState<Search[]>([]);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [doctype, setDoctype] = useState("Item");

  const load = async () => {
    try {
      const r = await api<{ searches: Search[] }>("/api/portal/saved-searches");
      setSearches(r.searches);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  useEffect(() => {
    api<{ searches: Search[] }>("/api/portal/saved-searches")
      .then((r) => setSearches(r.searches))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const save = async () => {
    setError("");
    try {
      await api("/api/portal/saved-searches", { method: "POST", body: JSON.stringify({ name, doctype, filters: {} }) });
      setName("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div>
      <h1>Saved Searches</h1>
      {error && <div className="alert error">{error}</div>}
      <div className="toolbar">
        <input placeholder="Search name…" value={name} onChange={(e) => setName(e.target.value)} aria-label="Search name" />
        <input placeholder="DocType…" value={doctype} onChange={(e) => setDoctype(e.target.value)} aria-label="DocType" />
        <button className="btn primary" onClick={save} disabled={!name.trim() || !doctype.trim()}>Save search</button>
      </div>
      {searches.length === 0 ? <p className="muted">No saved searches yet.</p> : (
        <table>
          <thead><tr><th>Name</th><th>DocType</th><th>Created</th></tr></thead>
          <tbody>
            {searches.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td><Link href={`/doc/${encodeURIComponent(s.doctype)}`}>{s.doctype}</Link></td>
                <td>{String(s.created_at).slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
