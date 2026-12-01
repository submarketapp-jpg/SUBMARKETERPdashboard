// components/WorkspacesScreen.tsx — the Desk Workspaces screen: the 37
// workspaces from app_desk_workspace rendered the way Desk renders them,
// one screen per workspace — a shortcuts row (the Desk tiles: "New Sales
// Invoice" opens the new form, others open the list), then the link cards
// (Card Break -> a card; its Links inside, each DocType link with the live
// tenant count). Reports and Pages keep their label with an honest tag —
// there is no report engine or page renderer here yet.
// The old flat lists (this app's own navigation, the source repo paths)
// stay, in a collapsed panel at the bottom — data is never subtracted.
"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BarChart3, ChevronDown, FileText, Hash, Plus, Search } from "lucide-react";
import { api } from "@/lib/client";

type NavWorkspace = { name: string; label: string; module: string; app: string; icon: string; links: { idx: number; type: string; label: string; link_to: string; link_type: string }[]; link_count: number };

type SidebarsResp = {
  source_workspaces: { app: string; path: string; name: string | null; label: string | null }[];
  source_count: number;
  db_workspaces: NavWorkspace[];
  db_workspace_count: number;
  app_modules: { name: string; entries: number }[];
  portal_domains: { key: string; label: string; screens: number }[];
};

type WorkspaceResp = {
  workspace: { name: string; label: string; module: string; app: string; icon: string; parent_page: string };
  shortcuts: { idx: number; label: string; link_to: string; link_type: string; is_new: boolean; count: number | null }[];
  cards: { label: string; links: { idx: number; type: string; label: string; link_to: string; link_type: string; is_query_report: boolean; count: number | null }[] }[];
};

function shortcutIcon(s: WorkspaceResp["shortcuts"][number]) {
  if (s.is_new) return <Plus size={15} aria-hidden />;
  if (s.link_type === "Report") return <BarChart3 size={15} aria-hidden />;
  return <FileText size={15} aria-hidden />;
}

function ShortcutTile({ s }: { s: WorkspaceResp["shortcuts"][number] }) {
  if (s.link_type === "DocType" && s.link_to) {
    const href = s.is_new
      ? `/doc/${encodeURIComponent(s.link_to)}?new=1`
      : `/doc/${encodeURIComponent(s.link_to)}`;
    return (
      <Link href={href} className="sc-tile">
        <span className="sc-ico">{shortcutIcon(s)}</span>
        <span className="sc-label">{s.label}</span>
        <span className="sc-sub">{s.is_new ? `New ${s.link_to}` : `${s.count ?? 0} records`}</span>
      </Link>
    );
  }
  return (
    <div className="sc-tile" title={`${s.link_type} — no screen for this link type here yet`}>
      <span className="sc-ico">{shortcutIcon(s)}</span>
      <span className="sc-label">{s.label}</span>
      <span className="sc-sub">{s.link_type}</span>
    </div>
  );
}

function CardLink({ l }: { l: WorkspaceResp["cards"][number]["links"][number] }) {
  if (l.link_type === "DocType" && l.link_to) {
    return (
      <Link href={`/doc/${encodeURIComponent(l.link_to)}`} className="ws-link">
        <span>{l.label}</span>
        <span className="ws-count">{l.count ?? 0}</span>
      </Link>
    );
  }
  const tag = l.link_type === "Report" ? (l.is_query_report ? "query report" : "report") : l.link_type.toLowerCase();
  return (
    <span className="ws-link" title={`${l.link_type}${l.is_query_report ? " (query report)" : ""} — no screen for this link type here yet`}>
      <span>{l.label}</span>
      <span className="tag">{tag}</span>
    </span>
  );
}

function WorkspacesInner() {
  const search = useSearchParams();
  const [nav, setNav] = useState<SidebarsResp | null>(null);
  const [ws, setWs] = useState<WorkspaceResp | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [showSources, setShowSources] = useState(false);
  const selected = ws?.workspace.name ?? "";

  useEffect(() => {
    api<SidebarsResp>("/api/frappe/sidebars")
      .then((d) => {
        setNav(d);
        if (!search.get("ws") && d.db_workspaces.length > 0) setWs(null); // pick happens below
      })
      .catch((e) => setError(e.message));
  }, []);

  const pick = useCallback((name: string) => {
    setError("");
    setWs(null);
    api<WorkspaceResp>(`/api/frappe/workspace/${encodeURIComponent(name)}`)
      .then(setWs)
      .catch((e) => setError(e.message));
  }, []);

  // Deep-link ?ws= once; default to the first workspace. The fetch runs
  // directly (setState lands in the async continuation, not the effect body).
  useEffect(() => {
    if (!nav) return;
    const want = search.get("ws") ?? nav.db_workspaces[0]?.name;
    if (!want) return;
    api<WorkspaceResp>(`/api/frappe/workspace/${encodeURIComponent(want)}`)
      .then(setWs)
      .catch((e) => setError(e.message));
  }, [nav]);

  const byApp = new Map<string, NavWorkspace[]>();
  for (const w of nav?.db_workspaces ?? []) {
    const t = w.label.toLowerCase().includes(filter.toLowerCase()) || w.app.includes(filter.toLowerCase())
      ? (byApp.get(w.app) ?? [])
      : null;
    if (t) { t.push(w); byApp.set(w.app, t); }
  }

  const sourceFor = (name: string) =>
    nav?.source_workspaces.find((s) => s.name === name || s.label === name)?.path;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/frappe">Frappe source</Link>
            <span className="sep" aria-hidden>/</span>
            <span className="cur">Workspaces</span>
          </div>
          <h1>Workspaces</h1>
          <div className="sub">
            {nav ? `${nav.db_workspace_count} Desk workspaces from app_desk_workspace — rendered screen by screen: shortcuts, card links, live counts.` : "Loading…"}
          </div>
        </div>
        <div className="page-actions">
          <div className="filter-wrap toolbar" style={{ marginBottom: 0 }}>
            <Search size={14} aria-hidden style={{ color: "var(--text-3)" }} />
            <input
              type="text"
              placeholder="Filter workspaces…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter workspaces"
              style={{ border: "none", outline: "none", background: "transparent" }}
            />
          </div>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="ws-layout">
        <nav className="ws-nav" aria-label="Workspaces">
          {[...byApp.entries()].map(([app, list]) => (
            <div key={app}>
              <div className="ws-app-head">{app}</div>
              {list.map((w) => (
                <button
                  key={w.name}
                  className={`ws-item${selected === w.name ? " active" : ""}`}
                  onClick={() => pick(w.name)}
                >
                  <Hash size={12} aria-hidden />
                  <span>{w.label || w.name}</span>
                  <span style={{ marginLeft: "auto", fontSize: 10, color: "inherit", opacity: 0.7 }}>{w.link_count}</span>
                </button>
              ))}
            </div>
          ))}
          {nav && byApp.size === 0 && <p className="muted small" style={{ padding: "8px 12px" }}>No workspaces match “{filter}”.</p>}
        </nav>
        <div style={{ minWidth: 0 }}>
          {!ws && !error && <p className="muted">Loading workspace…</p>}
          {ws && (
            <>
              <div className="page-head" style={{ marginBottom: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{ws.workspace.label || ws.workspace.name}</h2>
                  <div className="sub" style={{ fontSize: 12 }}>
                    {ws.workspace.module || "—"} · app {ws.workspace.app}
                    {sourceFor(ws.workspace.name) ? <> · source <span className="mono">{sourceFor(ws.workspace.name)}</span></> : null}
                    {" · "}
                    {ws.shortcuts.length} shortcuts · {ws.cards.length} cards
                  </div>
                </div>
              </div>
              {ws.shortcuts.length > 0 && (
                <div className="sc-grid">
                  {ws.shortcuts.map((s) => <ShortcutTile key={s.idx} s={s} />)}
                </div>
              )}
              {ws.cards.length > 0 && (
                <div className="ws-cards">
                  {ws.cards.map((c, i) => (
                    <div className="ws-card" key={`${c.label}-${i}`}>
                      <h4>{c.label || "Links"}</h4>
                      <div className="ws-links">
                        {c.links.map((l) => <CardLink key={l.idx} l={l} />)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {ws.shortcuts.length === 0 && ws.cards.length === 0 && (
                <p className="muted">This workspace defines no shortcuts or cards.</p>
              )}
            </>
          )}

          {/* The old flat lists, kept — this app's own navigation and the
              source repo definitions — collapsed below the screen. */}
          {nav && (
            <div className="desk-section" style={{ marginTop: 24 }}>
              <button type="button" className="desk-section-head" aria-expanded={showSources} onClick={() => setShowSources(!showSources)}>
                <span className="s-label">Raw sidebar data ({nav.source_count} source definitions · {nav.app_modules.length} app modules · {nav.portal_domains.length} portal domains)</span>
                <span className="s-caret"><ChevronDown size={14} aria-hidden /></span>
              </button>
              {showSources && (
                <div className="desk-section-body">
                  <div className="grid cols-3">
                    <div>
                      <h3>This app — REI modules</h3>
                      <ul className="small" style={{ paddingLeft: 16, margin: 0 }}>
                        {nav.app_modules.map((m) => <li key={m.name}>{m.name} — {m.entries} DocTypes</li>)}
                      </ul>
                      <h3>Portal domains</h3>
                      <ul className="small" style={{ paddingLeft: 16, margin: 0 }}>
                        {nav.portal_domains.map((d) => <li key={d.key}>{d.label} — {d.screens} screens</li>)}
                      </ul>
                    </div>
                    <div style={{ gridColumn: "2 / -1" }}>
                      <h3>Source workspaces in the Frappe repos ({nav.source_count})</h3>
                      {nav.source_workspaces.length === 0 ? (
                        <p className="muted small">No workspace definitions found in the sparse checkout.</p>
                      ) : (
                        <ul className="mono small" style={{ paddingLeft: 16, margin: 0, maxHeight: 260, overflowY: "auto" }}>
                          {nav.source_workspaces.map((w, i) => <li key={i}>{w.app}/{w.path} — {w.name ?? w.label ?? ""}</li>)}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WorkspacesScreen() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <WorkspacesInner />
    </Suspense>
  );
}
