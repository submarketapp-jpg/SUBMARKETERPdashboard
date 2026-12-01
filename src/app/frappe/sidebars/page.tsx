// app/frappe/sidebars/page.tsx — source workspaces/sidebars from the Frappe
// repos vs this app's own navigation.
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Resp = {
  source_workspaces: { app: string; path: string; name: string | null; label: string | null }[];
  source_count: number;
  app_modules: { name: string; entries: number }[];
  portal_domains: { key: string; label: string; screens: number }[];
};

export default function SidebarsPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Resp>("/api/frappe/sidebars").then(setData).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div>
      <h1>Sidebars</h1>
      <div className="grid cols-2">
        <div className="card">
          <h2>This app's navigation</h2>
          <h3>REI modules</h3>
          <ul>{data.app_modules.map((m) => <li key={m.name}>{m.name} — {m.entries} DocTypes</li>)}</ul>
          <h3>Portal domains</h3>
          <ul>{data.portal_domains.map((d) => <li key={d.key}>{d.label} — {d.screens} screens</li>)}</ul>
        </div>
        <div className="card">
          <h2>Source workspaces ({data.source_count})</h2>
          {data.source_workspaces.length === 0 ? (
            <p className="muted">No workspace definitions found in the sparse checkout yet — the hooks enumeration may still be running.</p>
          ) : (
            <ul>{data.source_workspaces.map((w, i) => <li key={i} className="mono small">{w.app}/{w.path} — {w.name ?? w.label ?? ""}</li>)}</ul>
          )}
        </div>
      </div>
    </div>
  );
}
