// components/TopBar.tsx — the 56px header, WHITE like the portal: stone-gray
// logo mark, light search input with ⌘K, outline buttons and one primary
// (+ Create) in the stone-gray accent. The search dropdown is how you reach
// the facets: pick a scope, pick a facet chip, or open a live result — Enter
// goes to the scope's list.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Bell,
  Building2,
  ChevronDown,
  Handshake,
  Home,
  Landmark,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  Search,
  Settings,
  UserRound,
  UserRoundPlus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "@/lib/client";
import { toggleRails } from "@/lib/rails";

type Scope = "properties" | "deals" | "loans" | "doctypes";
const SCOPES: { id: Scope; label: string; href: (q: string) => string }[] = [
  { id: "properties", label: "Properties", href: (q) => `/invest${q ? `?q=${encodeURIComponent(q)}` : ""}` },
  { id: "deals", label: "Deals", href: (q) => `/doc/Opportunity${q ? `?q=${encodeURIComponent(q)}` : ""}` },
  { id: "loans", label: "Loans", href: (q) => `/doc/Loan${q ? `?q=${encodeURIComponent(q)}` : ""}` },
  { id: "doctypes", label: "DocTypes", href: (q) => `/frappe${q ? `?q=${encodeURIComponent(q)}` : ""}` },
];

type Result = { name: string; sub: string; href: string };

const CREATE_LINKS: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "New Property", href: "/doc/Item", icon: Building2 },
  { label: "New Lead", href: "/doc/CRM Lead", icon: UserRoundPlus },
  { label: "New Deal", href: "/doc/CRM Deal", icon: Handshake },
  { label: "New Loan", href: "/doc/Loan", icon: Banknote },
  { label: "New Invoice", href: "/doc/Sales Invoice", icon: Receipt },
  { label: "Sell Property", href: "/sell", icon: Home },
];

export default function TopBar() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<Scope>("properties");
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [facets, setFacets] = useState<{ param: string; values: { value: string; count: number }[] }[]>([]);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close the dropdowns on outside click / Escape.
  useEffect(() => {
    if (!open && !createOpen) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCreateOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setCreateOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, createOpen]);

  // Live results + facets for the current scope and query.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        if (scope === "properties") {
          const r = await api<{ rows: { name: string; item_name: string; city: string | null; state: string | null; list_price_cents: string | null }[]; facets: Record<string, { value: string; count: number }[]> }>(
            `/api/invest/properties?q=${encodeURIComponent(q)}&limit=5`
          );
          if (cancelled) return;
          setResults(r.rows.map((row) => ({
            name: row.item_name || row.name,
            sub: [row.city, row.state].filter(Boolean).join(", "),
            href: `/doc/Item/${encodeURIComponent(row.name)}`,
          })));
          setFacets(["property_type", "city", "beds"].map((p) => ({
            param: p,
            values: (r.facets[p] ?? []).slice(0, 6),
          })).filter((f) => f.values.length > 0));
        } else if (scope === "deals") {
          const r = await api<{ rows: Record<string, unknown>[] }>(`/api/doc/Opportunity?q=${encodeURIComponent(q)}&limit=5`);
          if (cancelled) return;
          setResults(r.rows.map((row) => ({
            name: String(row.name ?? ""),
            sub: String(row.status ?? row.opportunity_from ?? ""),
            href: `/doc/Opportunity/${encodeURIComponent(String(row.name ?? ""))}`,
          })));
          setFacets([]);
        } else if (scope === "loans") {
          const r = await api<{ rows: Record<string, unknown>[] }>(`/api/doc/Loan?q=${encodeURIComponent(q)}&limit=5`);
          if (cancelled) return;
          setResults(r.rows.map((row) => ({
            name: String(row.name ?? ""),
            sub: String(row.status ?? row.applicant ?? ""),
            href: `/doc/Loan/${encodeURIComponent(String(row.name ?? ""))}`,
          })));
          setFacets([]);
        } else {
          const r = await api<{ rows: { name: string; module: string }[] }>(`/api/catalog?q=${encodeURIComponent(q)}`);
          if (cancelled) return;
          setResults(r.rows.slice(0, 5).map((row) => ({
            name: row.name, sub: row.module, href: `/doc/${encodeURIComponent(row.name)}`,
          })));
          setFacets([]);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, scope, open]);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const target = SCOPES.find((s) => s.id === scope)!;
    setOpen(false);
    router.push(target.href(q.trim()));
  }

  return (
    <header className="topbar">
      {/* The ONE sidebar control, in the header nav's left-hand corner.
          State-independent DOM: both icons render and the html.rail-*
          classes pick the visible one (globals.css), so the markup hydrates
          identically — the class ships collapsed from the server and the
          rails store keeps it in step after every click. */}
      <button
        type="button"
        className="icon-btn rail-toggle"
        title="Toggle sidebar"
        aria-label="Toggle sidebar"
        onClick={toggleRails}
      >
        <span className="icon-when-open"><PanelLeftClose size={16} aria-hidden /></span>
        <span className="icon-when-closed"><PanelLeftOpen size={16} aria-hidden /></span>
      </button>
      <div className="org">
        <span className="mark" title="Submarket — real-estate operations workspace">
          <Landmark size={15} aria-hidden />
        </span>
        <span>Submarket</span>
        <span className="muted small">Operations Workspace</span>
      </div>
      <div className="search-wrap" ref={boxRef}>
        <form
          className="search"
          onSubmit={submit}
        >
          <Search size={16} aria-hidden />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            placeholder="Search properties, deals, loans, DocTypes…"
            aria-label="Search"
            autoComplete="off"
          />
          <span className="kbd">⌘K</span>
        </form>
        {open && (
          <div className="search-dropdown" role="listbox" aria-label="Search results and facets">
            <div className="scope-tabs">
              {SCOPES.map((s) => (
                <button
                  key={s.id}
                  className={scope === s.id ? "active" : ""}
                  onClick={() => setScope(s.id)}
                  type="button"
                >
                  {s.label}
                </button>
              ))}
            </div>
            {facets.length > 0 && (
              <div className="dropdown-facets">
                {facets.map((f) => (
                  <div key={f.param} className="dropdown-facet">
                    <span className="muted small">{f.param.replace("_", " ")}:</span>
                    {f.values.map((v) => (
                      <button
                        key={v.value}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(`/invest?${f.param}=${encodeURIComponent(v.value)}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`);
                        }}
                      >
                        {v.value} ({v.count})
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className="dropdown-results">
              {loading && <p className="muted small">Searching…</p>}
              {!loading && results.length === 0 && <p className="muted small">No matches{q ? ` for “${q}”` : ""} — press Enter to open the full list.</p>}
              {results.map((r) => (
                <Link key={r.href} href={r.href} onClick={() => setOpen(false)} className="dropdown-result">
                  <span>{r.name}</span>
                  {r.sub && <span className="muted small">{r.sub}</span>}
                </Link>
              ))}
            </div>
            <button type="button" className="dropdown-all" onClick={() => submit()}>
              See all {SCOPES.find((s) => s.id === scope)!.label.toLowerCase()}
              {q.trim() ? ` for “${q.trim()}”` : ""} →
            </button>
          </div>
        )}
      </div>
      <div className="spacer" />
      <div className="create-wrap">
        <button className="btn primary" type="button" onClick={() => setCreateOpen((v) => !v)} aria-haspopup="true" aria-expanded={createOpen}>
          <Plus size={14} aria-hidden /> Create <ChevronDown size={12} aria-hidden />
        </button>
        {createOpen && (
          <div className="create-menu" role="menu">
            <div className="pm-head">Create</div>
            {CREATE_LINKS.map((c) => (
              <Link key={c.label} href={c.href} onClick={() => setCreateOpen(false)} role="menuitem">
                <c.icon size={16} aria-hidden /> {c.label}
              </Link>
            ))}
          </div>
        )}
      </div>
      <Link href="/jobs" className="btn">Jobs</Link>
      <Link href="/portal/profile" className="btn">My Account</Link>
      <Link href="/doc/Communication" className="icon-btn" title="Notifications" aria-label="Notifications"><Bell size={15} aria-hidden /></Link>
      <Link href="/doc/System Settings" className="icon-btn" title="Settings" aria-label="Settings"><Settings size={15} aria-hidden /></Link>
      <span className="mark avatar" title="My Account"><UserRound size={15} aria-hidden /></span>
    </header>
  );
}
