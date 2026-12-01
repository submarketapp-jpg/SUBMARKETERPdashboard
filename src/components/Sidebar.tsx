// components/Sidebar.tsx — the double sidebar (icon rail + side rail),
// client-side so it can mark the active section/leaf from the URL. It
// follows the production ERP: the icon rail is always visible; the side
// rail paints ALWAYS COLLAPSED and opens only on a person's click of the
// one toggle in the header nav (TopBar, left-hand corner) — there is no
// other collapse control anywhere in the rails. Inside the side rail,
// every root section sits in its own block with a hairline divider
// between blocks; every parent (group head) carries its own circular
// icon chip and rotating chevron; every leaf carries the same
// circled-dot glyph; the active leaf's whole trail highlights — accent
// chip + bold name on each parent, accent pill on the leaf — so rail,
// parents and leaf always light up consistently.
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
  ChevronDown,
  Search,
  CircleDot,
  // parent-chip icons (curated per group label)
  Store,
  Receipt,
  ReceiptText,
  Landmark,
  CalendarClock,
  Calculator,
  HardHat,
  Users,
  LifeBuoy,
  ShoppingCart,
  ShoppingBag,
  BookOpen,
  Armchair,
  Clock,
  CalendarDays,
  Gauge,
  Hourglass,
  UserRoundPlus,
  Percent,
  Package,
  ClipboardList,
  Layers,
  Wrench,
  Network,
  Construction,
  FilePen,
  Sparkles,
  Bell,
  ClipboardCheck,
  Handshake,
  CircleDollarSign,
  DoorOpen,
  PieChart,
  ListTodo,
  ListChecks,
  Ticket,
  Eye,
  Barcode,
  QrCode,
  PiggyBank,
  Hammer,
  CalendarCheck,
  CalendarRange,
  Timer,
  AlarmClock,
  CalendarPlus,
  Sun,
  Plane,
  ScrollText,
  LayoutTemplate,
  Scale,
  Award,
  Gift,
  SlidersHorizontal,
  KeyRound,
  Printer,
  Mail,
  Plug,
  Server,
  Folder,
  LayoutGrid,
  Star,
  Zap,
  Globe,
  Compass,
  Target,
  Shield,
  Bookmark,
  Tag,
  Flag,
  Activity,
  Map,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NAV_SECTIONS, type NavNode } from "@/lib/nav";
import { useRailsClasses } from "@/lib/rails";

// One icon per section (the icon rail) — the icon describes the section,
// the label underneath stays Sunny's exact naming. Boxes is the fallback.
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

// Every parent in the tree carries its own icon chip, like the production
// ERP's flyout (CRM Overview, Contacts, …). Known groups get a curated,
// semantic icon; any other group deterministically hashes to a pool icon,
// so a label always renders the same icon wherever it appears.
const GROUP_ICONS: Record<string, LucideIcon> = {
  // depth-0 groups
  "Real Estate": Building2,
  "Home Sale": Home,
  Market: Store,
  Buy: ShoppingBag,
  "My Funding": HandCoins,
  "Funding Loans": Landmark,
  "Collections & Dunning": Receipt,
  "Repayments & Restructuring": CalendarClock,
  "Accounting & Processing": Calculator,
  "Property Management": Building2,
  "Construction Project Management": HardHat,
  CRM: Users,
  Support: LifeBuoy,
  Selling: ShoppingCart,
  Buying: ShoppingBag,
  Stock: Boxes,
  Accounting: BookOpen,
  Assets: Armchair,
  "Shift & Attendance": Clock,
  Leaves: CalendarDays,
  Expenses: ReceiptText,
  Payroll: Banknote,
  Performance: Gauge,
  Tenure: Hourglass,
  Recruitment: UserRoundPlus,
  "Tax & Benefits": Percent,
  "Loan Reports": ChartColumn,
  "Accounting Reports": BookOpen,
  "Sales Reports": TrendingUp,
  "Buying Reports": Package,
  "Construction Project Reports": ClipboardList,
  "Stock Reports": Layers,
  "Asset Reports": Wrench,
  "HR Reports": Users,
  Company: Network,
  "Construction Project": Construction,
  "Loan Origination": FilePen,
  HR: Briefcase,
  // depth-1 groups
  "Find Deals": Target,
  "Map & Analytics": Map,
  Results: ListChecks,
  "Property Details": Home,
  "Property Intelligence": Sparkles,
  "Deal alerts": Bell,
  Modeling: Calculator,
  Playbooks: BookOpen,
  "Condition Assessments": ClipboardCheck,
  "Deal Management": Handshake,
  "Financial Calculator": Calculator,
  Loans: CircleDollarSign,
  Renters: DoorOpen,
  Finances: Wallet,
  "Portfolio & Assets": PieChart,
  "Construction Reports": ClipboardList,
  Subcontracting: Users,
  Tools: Wrench,
  Construction: Construction,
  "Leads & Lists": ListTodo,
  "List Pipeline": ListTodo,
  Tasks: ListChecks,
  Tickets: Ticket,
  "Public Views": Eye,
  Items: Package,
  POS: Barcode,
  "Serial & Batch": QrCode,
  Banking: PiggyBank,
  Taxes: Percent,
  Budgeting: Wallet,
  "Value Changes": TrendingUp,
  Maintenance: Hammer,
  Attendance: CalendarCheck,
  "Shift Assignments": CalendarRange,
  Shift: Clock,
  Timesheets: Timer,
  Overtime: AlarmClock,
  "Leave Allocations": CalendarPlus,
  Holidays: Sun,
  "Expenses & Advances": ReceiptText,
  Travel: Plane,
  "Accounting Entries": ScrollText,
  Templates: LayoutTemplate,
  Grievance: Scale,
  Training: GraduationCap,
  Planning: CalendarDays,
  "Income Tax": Percent,
  "Flexible Benefits": Gift,
  Gratuity: Award,
  "Tax & Exemption Settings": SlidersHorizontal,
  Organization: Network,
  Access: KeyRound,
  Printing: Printer,
  Email: Mail,
  Data: Database,
  Integrations: Plug,
  System: Server,
  Sales: ShoppingCart,
  Asset: Armchair,
  Masters: Folder,
  Leave: CalendarDays,
  // depth-2 groups
  "Loan Type": Landmark,
  Inputs: SlidersHorizontal,
};

// Fallback pool — deterministic per label, so unmapped groups still get a
// stable "own" icon.
const ICON_POOL: LucideIcon[] = [
  Folder, LayoutGrid, Star, Zap, Globe, Compass, Target, Shield,
  Bookmark, Tag, Flag, Activity, Map, Layers, ListTodo, ClipboardList,
];

// The chip colors — muted institutional tones from the app palette (the
// production ERP gives every parent its own colored circle).
const CHIP_COLORS = [
  "#2E4455", // stone
  "#495E79", // slate — the sidebar blue
  "#2F7A4F", // green
  "#2E6E63", // teal
  "#A86414", // amber
  "#8C3A3A", // maroon
  "#6E4A6E", // plum
  "#4E5D6C", // steel
];

function hashLabel(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  return h;
}

function groupIcon(label: string): LucideIcon {
  return GROUP_ICONS[label] ?? ICON_POOL[hashLabel(label) % ICON_POOL.length];
}

function chipColor(label: string): string {
  return CHIP_COLORS[hashLabel(label) % CHIP_COLORS.length];
}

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
  // html.rail-collapsed does the hiding (globals.css); applied post-hydration
  // by the store's class-sync effect. The ONLY toggle is in the TopBar.
  useRailsClasses();

  const tree = useMemo(
    () => (filter.trim() ? filterTree(section.children, filter.trim()) : section.children),
    [filter, section]
  );

  function renderNodes(nodes: NavNode[], trail: string[], depth: number): React.ReactNode {
    const items = nodes.map((n, i) => {
      const path = [...trail, n.label].join(" / ");
      if (n.children) {
        const onActivePath = active.has(path);
        // Every group paints OPEN by default — the ACML tree never hides
        // anything behind a collapsed parent. A group only collapses when a
        // person collapses it.
        const isCollapsed = collapsed[path] ?? false;
        const hasKids = n.children.length > 0;
        const Icon = groupIcon(n.label);
        // An empty group (Buy, Tools — empty in the ACML) paints as a plain
        // row with its own icon chip: no chevron, nothing to expand.
        return (
          <div key={`g${i}-${path}`} className={`nav-group${isCollapsed ? "" : " open"}`}>
            <button
              type="button"
              className={`nav-group-head${onActivePath ? " on-trail" : ""}${hasKids ? "" : " no-kids"}`}
              onClick={() => hasKids && setCollapsed((c) => ({ ...c, [path]: !isCollapsed }))}
              aria-expanded={hasKids ? !isCollapsed : undefined}
            >
              <span
                className="nav-chip"
                style={{ background: onActivePath ? "var(--accent)" : chipColor(n.label) }}
                aria-hidden
              >
                <Icon size={13} aria-hidden />
              </span>
              <span className="name">{n.label}</span>
              {typeof n.count === "number" && (
                <span className="nav-count" aria-label={`${n.count} items`}>{n.count}</span>
              )}
              {hasKids && (
                <span className="nav-caret" aria-hidden>
                  <ChevronDown size={14} aria-hidden />
                </span>
              )}
            </button>
            {!isCollapsed && hasKids && <div className="nav-group-kids">{renderNodes(n.children, [...trail, n.label], depth + 1)}</div>}
          </div>
        );
      }
      const href = n.href ?? "#";
      return (
        <Link
          key={`l${i}-${path}`}
          href={href}
          className={path === activeLeafPath ? "active" : ""}
          title={n.label}
        >
          <CircleDot size={13} className="leaf-ic" aria-hidden />
          <span>{n.label}</span>
          {typeof n.count === "number" && (
            <span className="nav-count" aria-label={`${n.count} items`}>{n.count}</span>
          )}
        </Link>
      );
    });
    // Root sections sit in their own blocks with hairline dividers between
    // them — exactly the production ERP's flyout grouping.
    if (depth === 0) {
      return items.map((item, i) => (
        <div className="nav-root" key={`root-${i}`}>
          {item}
        </div>
      ));
    }
    return items;
  }

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  // One active rail icon at a time: on the dashboard (no ?section=) only the
  // dashboard mark lights; on a record/leaf, only its section; with an
  // explicit ?section=, only that one. Never two highlights at once.
  const railActive = (name: string): boolean =>
    (!isFrappe && !isStudio && sectionParam === name) ||
    (!isFrappe && !isStudio && !sectionParam && activeLeaf?.section === name);

  return (
    <>
      <nav className="icon-rail" aria-label="Sections">
        <Link href="/" title="Dashboard" style={{ textDecoration: "none" }}>
          <button
            className={pathname === "/" && !sectionParam ? "active" : ""}
            title="Dashboard"
            aria-label="Dashboard"
          >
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
              <button className={railActive(s.name) ? "active" : ""} title={s.name} aria-label={s.name}>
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
      </nav>
      <aside className="side-rail" aria-label="Navigation">
        {isFrappe ? (
          <>
            <div className="rail-header">
              <span className="rail-title">Frappe Source Catalog</span>
            </div>
            <div className="nav-tree">
              {[
                { label: "DocTypes (1,322)", href: "/frappe" },
                { label: "Workflows", href: "/frappe/workflows" },
                { label: "Workspaces", href: "/frappe/sidebars" },
                { label: "Assets", href: "/frappe/assets" },
              ].map((item) => (
                <div className="nav-root" key={item.href}>
                  <Link href={item.href} className={pathname === item.href ? "active" : ""}>
                    <CircleDot size={13} className="leaf-ic" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                </div>
              ))}
            </div>
          </>
        ) : isStudio ? (
          <>
            <div className="rail-header">
              <span className="rail-title">Schema Studio</span>
            </div>
            <div className="nav-tree">
              {[
                { label: "Add a field", href: "/studio" },
                { label: "Browse DocTypes", href: "/frappe" },
              ].map((item) => (
                <div className="nav-root" key={item.href}>
                  <Link href={item.href} className={pathname === item.href ? "active" : ""}>
                    <CircleDot size={13} className="leaf-ic" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="rail-header">
              <span className="rail-title">{section.name}</span>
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
    </>
  );
}
