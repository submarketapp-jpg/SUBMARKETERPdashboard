// components/Sidebar.tsx — the double sidebar, client-side so it can mark
// the active section/leaf from the URL. Styling follows Sunny's
// Submarket_Investor_Portal.html exactly: both rails are WHITE; the icon
// rail carries stone-gray icons with the dark active square; the side rail
// is the structured column (header / filter / nav / footer) whose section
// headers and nav entries carry the one blue in the app (#495E79). Every
// leaf gets a dot bullet; group heads get a rotating chevron. Both rails
// collapse: the side-rail header button hides the side rail, the icon-rail
// button hides both — persisted in localStorage (lib/rails.ts, shared with
// the TopBar toggle). The rails never hide on phone; the CSS stacks them
// into the flow below 900px, and the collapse buttons still work there.
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Library,
  Database,
  MessageSquare,
  TrendingUp,
  Home,
  HandCoins,
  Banknote,
  Building2,
  Contact,
  Wallet,
  UsersRound,
  GraduationCap,
  Briefcase,
  ChartColumn,
  Settings,
  Boxes,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  Search,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NAV_SECTIONS, type NavNode } from "@/lib/nav";
import { useRails, useRailsClasses } from "@/lib/rails";

// One icon per Sunny section — the icon describes the section, the label
// underneath stays his exact naming. Boxes is the fallback for anything
// unmapped (a new section appearing in the generated nav).
const SECTION_ICONS: Record<string, LucideIcon> = {
  Messages: MessageSquare,
  Invest: TrendingUp,
  Sell: Home,
  Funding: HandCoins,
  Lending: Banknote,
  Manage: Building2,
  "Customer Management": Contact,
  Financial: Wallet,
  Team: UsersRound,
  Learn: GraduationCap,
  HR: Briefcase,
  Reports: ChartColumn,
  "COMPANY Settings": Settings,
};

function leafPath(href: string): string {
  return href.split("?")[0];
}

function isLeafActive(pathname: string, href: string): boolean {
  const p = leafPath(href);
  if (p === "/") return pathname === "/";
  return pathname === p || pathname.startsWith(p + "/");
}

function findActiveLeaf(pathname: string): { section: string; trail: string[] } | null {
  // First matching leaf in tree order. "/" is the dashboard, not a leaf —
  // never infer a section from it (the dashboard shows the ?section= param
  // or Invest). A leaf matches when its path equals the current path, or
  // the current path is a record under it (/doc/Item/<name>).
  if (pathname === "/") return null;
  for (const s of NAV_SECTIONS) {
    let hit: string[] | null = null;
    const walk = (nodes: NavNode[], trail: string[]): void => {
      for (const n of nodes) {
        if (hit) return;
        const t = [...trail, n.label];
        if (n.children) walk(n.children, t);
        else if (n.href && isLeafActive(pathname, n.href)) hit = t;
      }
    };
    walk(s.children, [s.name]);
    if (hit) return { section: s.name, trail: hit };
  }
  return null;
}

function filterTree(nodes: NavNode[], term: string): NavNode[] {
  const t = term.toLowerCase();
  const out: NavNode[] = [];
  for (const n of nodes) {
    if (n.children) {
      const kids = filterTree(n.children, term);
      if (kids.length > 0) out.push({ ...n, children: kids });
    } else if (n.label.toLowerCase().includes(t)) {
      out.push(n);
    }
  }
  return out;
}

export default function Sidebar() {
  const pathname = usePathname();
  const search = useSearchParams();
  const sectionParam = search.get("section");
  const isFrappe = pathname.startsWith("/frappe");
  const isStudio = pathname.startsWith("/studio");

  const activeLeaf = useMemo(() => findActiveLeaf(pathname), [pathname]);
  const activeSection =
    (sectionParam && NAV_SECTIONS.some((s) => s.name === sectionParam) ? sectionParam : null) ||
    activeLeaf?.section ||
    "Invest";
  const section = NAV_SECTIONS.find((s) => s.name === activeSection) ?? NAV_SECTIONS[1];
  // Prefixes of the one active trail, so its groups render expanded.
  const active = useMemo(() => {
    const out = new Set<string>();
    activeLeaf?.trail.forEach((_x, i) => out.add(activeLeaf.trail.slice(0, i + 1).join(" / ")));
    return out;
  }, [activeLeaf]);
  const activeLeafPath = activeLeaf ? activeLeaf.trail.join(" / ") : null;

  const [filter, setFilter] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [rails, setRails] = useRails();
  // html.rail-collapsed / html.rails-collapsed do the hiding (globals.css);
  // applied post-hydration by the store's class-sync effect.
  useRailsClasses();

  const tree = useMemo(
    () => (filter.trim() ? filterTree(section.children, filter.trim()) : section.children),
    [filter, section]
  );

  function renderNodes(nodes: NavNode[], trail: string[], depth: number): React.ReactNode {
    return nodes.map((n) => {
      const path = [...trail, n.label].join(" / ");
      if (n.children) {
        const onActivePath = active.has(path);
        const isCollapsed =
          collapsed[path] ?? (filter.trim() ? false : depth >= 2 && !onActivePath);
        return (
          <div key={path} className={`nav-group${isCollapsed ? "" : " open"}`}>
            <button
              type="button"
              className="nav-group-head"
              onClick={() => setCollapsed((c) => ({ ...c, [path]: !isCollapsed }))}
              aria-expanded={!isCollapsed}
            >
              <span className="name">{n.label}</span>
              <span className="nav-caret" aria-hidden>
                <ChevronDown size={14} aria-hidden />
              </span>
            </button>
            {!isCollapsed && <div className="nav-group-kids">{renderNodes(n.children, [...trail, n.label], depth + 1)}</div>}
          </div>
        );
      }
      const href = n.href ?? "#";
      return (
        <Link
          key={path}
          href={href}
          className={path === activeLeafPath ? "active" : ""}
          title={n.label}
        >
          <span className="item-dot" aria-hidden />
          <span>{n.label}</span>
        </Link>
      );
    });
  }

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <>
      <nav className="icon-rail" aria-label="Sections">
        <Link href="/" title="Dashboard" style={{ textDecoration: "none" }}>
          <button className={pathname === "/" && !sectionParam ? "active" : ""} title="Dashboard" aria-label="Dashboard">
            <LayoutDashboard size={20} aria-hidden />
          </button>
        </Link>
        {NAV_SECTIONS.map((s) => {
          const Icon = SECTION_ICONS[s.name] ?? Boxes;
          return (
            <Link
              key={s.name}
              href={`/?section=${encodeURIComponent(s.name)}&module=${encodeURIComponent(s.name)}`}
              style={{ textDecoration: "none" }}
            >
              <button className={!isFrappe && !isStudio && activeSection === s.name ? "active" : ""} title={s.name} aria-label={s.name}>
                <Icon size={20} aria-hidden />
              </button>
            </Link>
          );
        })}
        <Link href="/frappe" style={{ textDecoration: "none" }}>
          <button className={isFrappe ? "active" : ""} title="Frappe source catalog" aria-label="Frappe source catalog">
            <Library size={20} aria-hidden />
          </button>
        </Link>
        <Link href="/studio" style={{ textDecoration: "none" }}>
          <button className={isStudio ? "active" : ""} title="Schema Studio" aria-label="Schema Studio">
            <Database size={20} aria-hidden />
          </button>
        </Link>
        <button
          type="button"
          className="rail-collapse-btn"
          title="Hide both sidebars"
          onClick={() => setRails("all-collapsed")}
          aria-label="Hide both sidebars"
        >
          <ChevronsLeft size={16} aria-hidden />
        </button>
      </nav>
      <aside className="side-rail" aria-label="Navigation">
        {isFrappe ? (
          <>
            <div className="rail-header">
              <span className="rail-title">Frappe Source Catalog</span>
              <button type="button" className="rail-collapse-btn small" title="Hide side rail" onClick={() => setRails("side-collapsed")} aria-label="Hide side rail">
                <ChevronsLeft size={14} aria-hidden />
              </button>
            </div>
            <div className="nav-tree">
              <Link href="/frappe" className={pathname === "/frappe" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>DocTypes (1,322)</span>
              </Link>
              <Link href="/frappe/workflows" className={pathname === "/frappe/workflows" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>Workflows</span>
              </Link>
              <Link href="/frappe/sidebars" className={pathname === "/frappe/sidebars" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>Workspaces</span>
              </Link>
              <Link href="/frappe/assets" className={pathname === "/frappe/assets" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>Assets</span>
              </Link>
            </div>
          </>
        ) : isStudio ? (
          <>
            <div className="rail-header">
              <span className="rail-title">Schema Studio</span>
              <button type="button" className="rail-collapse-btn small" title="Hide side rail" onClick={() => setRails("side-collapsed")} aria-label="Hide side rail">
                <ChevronsLeft size={14} aria-hidden />
              </button>
            </div>
            <div className="nav-tree">
              <Link href="/studio" className={pathname === "/studio" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>Add a field</span>
              </Link>
              <Link href="/frappe" className={pathname === "/frappe" ? "active" : ""}>
                <span className="item-dot" aria-hidden />
                <span>Browse DocTypes</span>
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="rail-header">
              <span className="rail-title">{section.name}</span>
              <button type="button" className="rail-collapse-btn small" title="Hide side rail" onClick={() => setRails("side-collapsed")} aria-label="Hide side rail">
                <ChevronsLeft size={14} aria-hidden />
              </button>
            </div>
            <div className="rail-filter">
              <div className="filter-wrap">
                <Search size={15} aria-hidden />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  type="text"
                  placeholder="Filter…"
                  aria-label="Filter navigation"
                />
              </div>
            </div>
            <div className="nav-tree">
              {renderNodes(tree, [section.name], 0)}
              {filter.trim() && tree.length === 0 && (
                <p className="muted small" style={{ padding: "8px 12px", margin: 0 }}>No matches in {section.name} for “{filter}”.</p>
              )}
            </div>
          </>
        )}
        <div className="rail-footer">
          <div className="rail-status">
            <span><span className="dot" aria-hidden />Synced · live tenant data</span>
            <span suppressHydrationWarning>{today}</span>
          </div>
        </div>
      </aside>
      {rails !== "open" && (
        <button
          type="button"
          className="rails-expand"
          title="Show sidebars"
          onClick={() => setRails("open")}
          aria-label="Show sidebars"
        >
          <ChevronsRight size={18} aria-hidden />
        </button>
      )}
    </>
  );
}
