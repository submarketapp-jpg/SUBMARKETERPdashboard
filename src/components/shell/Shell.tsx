"use client";
// Shell — QuickBooks layout: top rail (company, search, reports, favorites,
// notifications, settings, user), icon rail ("+" create flyout at the top,
// module icons with blue active pill), a hairline separator, then the side
// panel with nested drawers (active leaf: blue fill + left bar), then main.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, Home, TrendingUp, Tag, HandCoins, Landmark, Building2, Contact, Calculator, Users, Search, ChartColumn, Star, Bell, Settings,
  ChevronRight, ChevronDown, PanelLeftClose, PanelLeftOpen, LogOut, Building, Check, HelpCircle, X, MessageSquare, House, ShieldCheck,
} from "lucide-react";
import { MODULES, CREATE_ACTIONS, HOMEOWNER_CREATE, REPORTS_TREE, SETTINGS_TREE, moduleFor, modulesFor, flatten, docHref, type Node, type Module } from "@/nav";
import { api, useApi, useDismiss, initials, ago, ToastProvider, Drawer, money, invalidate } from "@/components/ui";

const ICONS: Record<string, typeof Home> = {
  home: Home, invest: TrendingUp, sell: Tag, funding: HandCoins, lending: Landmark, manage: Building2, customers: Contact, accounting: Calculator, team: Users, messages: MessageSquare, buy: House,
};

type Me = { persona?: string; kyc?: Record<string, string>; property?: string | null; user: { email: string; name: string }; workspace: { name: string; slug: string; role: string } | null; workspaces: { slug: string; name: string; role: string }[]; companies: { name: string; abbr: string }[]; auth: boolean };

export default function Shell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <ShellInner>{children}</ShellInner>
      </Suspense>
    </ToastProvider>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const full = pathname + (search.toString() ? `?${search}` : "");
  const [panelOpen, setPanelOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [drawer, setDrawer] = useState<null | "settings" | "reports">(null);
  const me = useApi<Me>("/api/me");
  const persona = me.data?.persona;
  const modules = useMemo(() => modulesFor(persona), [persona]);
  const [moduleKey, setModuleKey] = useState<string>(() => moduleFor(pathname).key);

  useEffect(() => {
    const saved = localStorage.getItem("panel");
    if (saved === "0") setPanelOpen(false);
  }, []);
  useEffect(() => {
    setModuleKey(moduleFor(pathname, modules).key);
    setCreateOpen(false);
  }, [pathname, modules]);
  useEffect(() => {
    if (me.data?.workspace && !localStorage.getItem("ws")) localStorage.setItem("ws", me.data.workspace.slug);
  }, [me.data]);
  const togglePanel = () => {
    setPanelOpen((o) => {
      localStorage.setItem("panel", o ? "0" : "1");
      return !o;
    });
  };
  const mod = modules.find((m) => m.key === moduleKey) ?? modules[0];

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <TopRail me={me.data} onDrawer={setDrawer} drawer={drawer} homeowner={persona === "homeowner"} />
      <nav className="icon-rail" aria-label="Modules">
        <button className="rail-plus" aria-label="Create" title="Create" aria-expanded={createOpen} onClick={() => setCreateOpen((o) => !o)}>
          <Plus size={22} />
        </button>
        {modules.map((m) => {
          const Icon = ICONS[m.icon] ?? Home;
          const active = m.key === moduleKey;
          return (
            <RailItem key={m.key} m={m} active={active} Icon={Icon} panelOpen={panelOpen} full={full}
              onClick={() => {
                setModuleKey(m.key);
                if (!panelOpen) togglePanel();
              }} />
          );
        })}
        <div className="rail-sep" />
        <button className="rail-item" onClick={togglePanel} aria-label={panelOpen ? "Collapse menu" : "Expand menu"} title={panelOpen ? "Collapse menu" : "Expand menu"}>
          <span className="ico">{panelOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}</span>
          {panelOpen ? "Collapse" : "Expand"}
        </button>
      </nav>
      <aside className={`side-panel ${panelOpen ? "" : "collapsed"}`} aria-label={`${mod.title} menu`} aria-hidden={!panelOpen}>
        {panelOpen && <SidePanel title={mod.title} tree={mod.tree} full={full} home={mod.home} />}
      </aside>
      <main id="main" className="main" tabIndex={-1}>{children}</main>
      {createOpen && <CreateFlyout onClose={() => setCreateOpen(false)} groups={persona === "homeowner" ? HOMEOWNER_CREATE : CREATE_ACTIONS} />}
      {drawer === "settings" && (
        <Drawer title="Company settings" onClose={() => setDrawer(null)} side="right">
          <TreeMenu tree={SETTINGS_TREE} full={full} onPick={() => setDrawer(null)} />
        </Drawer>
      )}
      {drawer === "reports" && (
        <Drawer title="Reports" onClose={() => setDrawer(null)} side="right">
          <Link className="btn sm mb16" href="/app/reports" onClick={() => setDrawer(null)}>Open report center</Link>
          <TreeMenu tree={REPORTS_TREE} full={full} onPick={() => setDrawer(null)} />
        </Drawer>
      )}
    </div>
  );
}

function RailItem({ m, active, Icon, panelOpen, full, onClick }: { m: Module; active: boolean; Icon: typeof Home; panelOpen: boolean; full: string; onClick: () => void }) {
  const [fly, setFly] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();
  return (
    <div
      onMouseEnter={(e) => {
        if (panelOpen) return;
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        if (timer.current) clearTimeout(timer.current);
        setFly(r);
      }}
      onMouseLeave={() => {
        timer.current = setTimeout(() => setFly(null), 180);
      }}
    >
      <button className={`rail-item ${active ? "active" : ""}`} aria-current={active ? "true" : undefined}
        onClick={() => {
          onClick();
          if (!panelOpen) router.push(m.home);
        }}>
        <span className="ico"><Icon size={20} /></span>
        {m.label}
      </button>
      {fly && !panelOpen && (
        <div className="rail-flyout" style={{ top: Math.min(fly.top, window.innerHeight - 420), left: fly.right + 4 }}
          onMouseEnter={() => timer.current && clearTimeout(timer.current)} onMouseLeave={() => setFly(null)}>
          <h3>{m.title}</h3>
          <TreeMenu tree={m.tree} full={full} onPick={() => setFly(null)} />
        </div>
      )}
    </div>
  );
}

// Active-leaf resolution: exact href (path+query) wins; else path match; the
// leaf the person clicked last breaks ties so only ONE leaf lights up.
function useActive(tree: Node[], full: string) {
  return useMemo(() => {
    const leaves = flatten(tree);
    const last = typeof window !== "undefined" ? sessionStorage.getItem("nav-last") : null;
    const path = full.split("?")[0];
    const exact = leaves.filter((l) => l.href === full);
    const byPath = leaves.filter((l) => l.href!.split("?")[0] === path);
    const pool = exact.length ? exact : byPath;
    const pick = pool.find((l) => l.id === last) ?? pool[0];
    if (pick) return pick.id;
    // deepest prefix (a record page /app/x/NAME lights its list)
    const pref = leaves.filter((l) => l.href !== "/app" && path.startsWith(l.href!.split("?")[0] + "/")).sort((a, b) => b.href!.length - a.href!.length)[0];
    return pref?.id ?? null;
  }, [tree, full]);
}

function trailOf(tree: Node[], id: string | null): Set<string> {
  const out = new Set<string>();
  const walk = (nodes: Node[], stack: string[]): boolean => {
    for (const n of nodes) {
      if (n.id === id) {
        stack.forEach((s) => out.add(s));
        return true;
      }
      if (n.children && walk(n.children, [...stack, n.id])) return true;
    }
    return false;
  };
  walk(tree, []);
  return out;
}

function SidePanel({ title, tree, full, home }: { title: string; tree: Node[]; full: string; home: string }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => (q ? filterTree(tree, q.toLowerCase()) : tree), [tree, q]);
  return (
    <>
      <div className="panel-head">
        <h2><Link href={home} style={{ color: "inherit" }}>{title}</Link></h2>
      </div>
      <div className="panel-filter">
        <Search size={14} className="icon" />
        <input aria-label={`Filter ${title} menu`} placeholder="Find in menu" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="panel-nav">
        <TreeMenu tree={filtered} full={full} forceOpen={Boolean(q)} blocks />
      </div>
    </>
  );
}

function filterTree(nodes: Node[], q: string): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    if (n.label.toLowerCase().includes(q)) out.push(n);
    else if (n.children) {
      const c = filterTree(n.children, q);
      if (c.length) out.push({ ...n, children: c });
    }
  }
  return out;
}

export function TreeMenu({ tree, full, onPick, forceOpen, blocks }: { tree: Node[]; full: string; onPick?: () => void; forceOpen?: boolean; blocks?: boolean }) {
  const active = useActive(tree, full);
  const trail = useMemo(() => trailOf(tree, active), [tree, active]);
  const favs = useApi<{ favorites: { href: string; label: string }[] }>("/api/favorites");
  const favSet = new Set((favs.data?.favorites ?? []).map((f) => f.href));
  const toggleFav = async (n: Node) => {
    if (favSet.has(n.href!)) await api(`/api/favorites?href=${encodeURIComponent(n.href!)}`, { method: "DELETE" });
    else await api("/api/favorites", { method: "POST", json: { label: n.label, href: n.href } });
    invalidate("/api/favorites");
  };
  const render = (nodes: Node[], depth: number) =>
    nodes.map((n) =>
      n.children ? (
        <Group key={n.id} n={n} depth={depth} open={forceOpen || trail.has(n.id)} onTrail={trail.has(n.id)}>
          {render(n.children, depth + 1)}
        </Group>
      ) : (
        <Link key={n.id} href={n.href!} className={`nav-row leaf ${active === n.id ? "active" : ""}`} style={{ ["--depth" as string]: depth }}
          aria-current={active === n.id ? "page" : undefined}
          onClick={() => {
            sessionStorage.setItem("nav-last", n.id);
            onPick?.();
          }}>
          <span className="label">{n.label}</span>
          {n.count ? <span className="count">{n.count}</span> : null}
          <button type="button" className={`fav ${favSet.has(n.href!) ? "on" : ""}`} aria-label={favSet.has(n.href!) ? `Remove ${n.label} from favorites` : `Add ${n.label} to favorites`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleFav(n);
            }}>
            <Star size={13} fill={favSet.has(n.href!) ? "currentColor" : "none"} />
          </button>
        </Link>
      )
    );
  if (!blocks) return <div>{render(tree, 0)}</div>;
  // Top-level: each root group in its own block with a hairline divider.
  const leaves = tree.filter((n) => !n.children);
  const groups = tree.filter((n) => n.children);
  return (
    <>
      {leaves.length > 0 && <div className="nav-block">{render(leaves, 0)}</div>}
      {groups.map((g) => (
        <div className="nav-block" key={g.id}>{render([g], 0)}</div>
      ))}
    </>
  );
}

function Group({ n, depth, open: initial, onTrail, children }: { n: Node; depth: number; open: boolean; onTrail: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initial);
  useEffect(() => {
    if (initial) setOpen(true);
  }, [initial]);
  return (
    <div>
      <button type="button" className={`nav-row group ${onTrail ? "on-trail" : ""}`} style={{ ["--depth" as string]: depth }} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="label">{n.label}</span>
        <ChevronRight size={15} className="chev" />
      </button>
      {open && <div role="group">{children}</div>}
    </div>
  );
}

function CreateFlyout({ onClose, groups }: { onClose: () => void; groups: typeof CREATE_ACTIONS }) {
  const ref = useDismiss<HTMLDivElement>(true, onClose);
  return (
    <div ref={ref} className="create-flyout" role="dialog" aria-label="Create">
      <div className="row-flex mb16">
        <h2 style={{ margin: 0, fontSize: 18 }}>Create</h2>
        <span className="spacer" />
        <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="create-cols">
        {groups.map((g) => (
          <div key={g.group}>
            <h4>{g.group}</h4>
            {g.items.map((i) => (
              <Link key={i.label} href={i.href} onClick={onClose}>{i.label}</Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Top rail ───────────────────────────────────────────────────────────
function TopRail({ me, onDrawer, drawer, homeowner }: { me?: Me; onDrawer: (d: null | "settings" | "reports") => void; drawer: string | null; homeowner?: boolean }) {
  const unverified = me && me.kyc && me.kyc.identity !== "verified" && me.kyc.identity !== "submitted";
  return (
    <header className="topbar">
      <div className="brand"><Link href="/app" aria-label="Submarket home"><span className="brand-mark">S</span></Link></div>
      <CompanyMenu me={me} />
      <GlobalSearch />
      <div className="top-actions">
        {unverified && <Link className="top-btn verify-chip" href="/app/verify"><ShieldCheck size={17} /><span className="hide-sm">Finish verification</span></Link>}
        {!homeowner && <button className="top-btn" aria-expanded={drawer === "reports"} onClick={() => onDrawer("reports")}><ChartColumn size={18} /><span className="hide-sm">Reports</span></button>}
        <Favorites />
        <Notifications />
        {homeowner
          ? <Link className="top-btn" href="/app/settings/account" aria-label="Settings" title="Settings"><Settings size={19} /></Link>
          : <button className="top-btn" aria-label="Company settings" title="Company settings" aria-expanded={drawer === "settings"} onClick={() => onDrawer("settings")}><Settings size={19} /></button>}
        <Link className="top-btn" href="/app/reports" aria-label="Help" title="Help"><HelpCircle size={19} /></Link>
        <UserMenu me={me} />
      </div>
    </header>
  );
}

function CompanyMenu({ me }: { me?: Me }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const company = me?.companies?.[0]?.name ?? me?.workspace?.name ?? "Company";
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="company-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}><span>{company}</span><ChevronDown size={15} /></button>
      {open && (
        <div className="popover" style={{ top: "calc(100% + 6px)", left: 0, width: 300 }}>
          <div className="menu-label">Workspaces</div>
          {(me?.workspaces ?? []).map((w) => (
            <button key={w.slug} className="menu-item" onClick={() => {
              localStorage.setItem("ws", w.slug);
              window.location.reload();
            }}>
              <Building size={15} /> <span style={{ flex: 1 }}>{w.name}</span>
              {w.slug === me?.workspace?.slug && <Check size={15} color="var(--green)" />}
            </button>
          ))}
          {(me?.companies?.length ?? 0) > 0 && <div className="menu-label">Companies</div>}
          {(me?.companies ?? []).map((c) => (
            <Link key={c.name} className="menu-item" href={docHref("Company", c.name)} onClick={close}><Building2 size={15} /> {c.name}</Link>
          ))}
          <div className="menu-sep" />
          <Link className="menu-item" href="/app/setup" onClick={close}>Company setup</Link>
          <Link className="menu-item" href="/app/settings/users" onClick={close}>Manage users</Link>
        </div>
      )}
    </div>
  );
}

type Hit = { doctype?: string; name?: string; title?: string; kind: string; amount?: number; href?: string };
function GlobalSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const navHits = useMemo(() => {
    if (q.length < 2) return [];
    const all = [...MODULES.flatMap((m) => flatten(m.tree)), ...flatten(SETTINGS_TREE), ...flatten(REPORTS_TREE), ...CREATE_ACTIONS.flatMap((g) => g.items.map((i) => ({ id: i.href, label: `Create ${i.label.toLowerCase()}`, href: i.href })))];
    const seen = new Set<string>();
    return all.filter((n) => n.label.toLowerCase().includes(q.toLowerCase()) && !seen.has(n.href!) && seen.add(n.href!)).slice(0, 6);
  }, [q]);
  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      api<{ results: Hit[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((r) => setHits(r.results)).catch(() => setHits([]));
    }, 180);
    return () => clearTimeout(t);
  }, [q]);
  const items: { label: string; sub: string; href: string }[] = [
    ...navHits.map((n) => ({ label: n.label, sub: "Go to", href: n.href! })),
    ...hits.map((h) => ({ label: `${h.title ?? h.name ?? ""}${h.name && h.title && h.title !== h.name ? ` · ${h.name}` : ""}`, sub: `${h.kind}${h.amount ? ` · ${money(h.amount)}` : ""}`, href: h.href ?? docHref(h.doctype!, h.name) })),
  ];
  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        (document.getElementById("global-search") as HTMLInputElement | null)?.focus();
      }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);
  return (
    <div ref={ref} className="global-search">
      <Search size={16} className="icon" />
      <input id="global-search" role="combobox" aria-expanded={open && items.length > 0} aria-controls="gs-list" aria-label="Search"
        placeholder="Navigate. Find transactions, contacts, help, reports, and more." value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setSel(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setSel((s) => Math.min(s + 1, items.length - 1));
          else if (e.key === "ArrowUp") setSel((s) => Math.max(s - 1, 0));
          else if (e.key === "Enter" && items[sel]) go(items[sel].href);
        }} />
      {open && items.length > 0 && (
        <div className="combo-list" id="gs-list" role="listbox" style={{ maxHeight: 420 }}>
          {items.map((it, i) => (
            <div key={i} role="option" aria-selected={i === sel} className="combo-opt" onMouseDown={() => go(it.href)} onMouseEnter={() => setSel(i)}>
              <span>{it.label}</span><span className="sub">{it.sub}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Favorites() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const { data } = useApi<{ favorites: { id: string; label: string; href: string }[] }>("/api/favorites");
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="top-btn" aria-label="Favorites" title="Favorites" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Star size={19} /></button>
      {open && (
        <div className="popover" style={{ top: "calc(100% + 6px)", right: 0, width: 300 }}>
          <div className="pop-head">Favorites</div>
          {(data?.favorites ?? []).length === 0 && <div className="combo-empty">Star any menu item to pin it here.</div>}
          {(data?.favorites ?? []).map((f) => (
            <Link key={f.id} href={f.href} className="menu-item" onClick={close}><Star size={14} color="var(--amber)" fill="var(--amber)" /> {f.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const { data, reload } = useApi<{ notifications: { id: string; subject: string; body: string; href: string; read_at: string | null; created_at: string }[]; unread: number }>("/api/notifications");
  useEffect(() => {
    const t = setInterval(reload, 60000);
    return () => clearInterval(t);
  }, [reload]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="top-btn" aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`} title="Notifications" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={19} />
        {data?.unread ? <span className="badge">{data.unread > 99 ? "99+" : data.unread}</span> : null}
      </button>
      {open && (
        <div className="popover" style={{ top: "calc(100% + 6px)", right: 0, width: 380, maxHeight: 480, overflowY: "auto" }}>
          <div className="pop-head">
            Notifications
            {data?.unread ? <button className="link-btn small" onClick={async () => { await api("/api/notifications", { method: "POST", json: { all: true } }); reload(); }}>Mark all read</button> : null}
          </div>
          {(data?.notifications ?? []).length === 0 && <div className="combo-empty">You are all caught up.</div>}
          {(data?.notifications ?? []).map((n) => (
            <Link key={n.id} href={n.href || "#"} className="menu-item" style={{ alignItems: "flex-start", background: n.read_at ? undefined : "var(--blue-softer)" }}
              onClick={() => { api("/api/notifications", { method: "POST", json: { id: n.id } }).then(reload); close(); }}>
              <div>
                <div style={{ fontWeight: n.read_at ? 400 : 600 }}>{n.subject}</div>
                {n.body && <div className="small muted">{n.body}</div>}
                <div className="small muted">{ago(n.created_at)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu({ me }: { me?: Me }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const name = me?.user?.name || me?.user?.email || "User";
  return (
    <div ref={ref} style={{ position: "relative", marginLeft: 4 }}>
      <button className="top-btn" aria-label="Account" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{ padding: 0 }}>
        <span className="avatar">{initials(name)}</span>
      </button>
      {open && (
        <div className="popover" style={{ top: "calc(100% + 6px)", right: 0, width: 280 }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line-soft)" }}>
            <div style={{ fontWeight: 700 }}>{name}</div>
            <div className="small muted">{me?.user?.email}</div>
            <div className="small muted" style={{ textTransform: "capitalize" }}>{me?.workspace?.role} · {me?.workspace?.name}</div>
          </div>
          <Link className="menu-item" href="/app/settings/account" onClick={close}><Settings size={15} /> Account settings</Link>
          <Link className="menu-item" href="/app/verify" onClick={close}><ShieldCheck size={15} /> Verification</Link>
          <Link className="menu-item" href="/app/settings/upgrade" onClick={close}><TrendingUp size={15} /> {me?.persona === "homeowner" ? "Upgrade" : "Switch portal"}</Link>
          {me?.persona !== "homeowner" && <>
            <Link className="menu-item" href="/app/settings/users" onClick={close}><Users size={15} /> Manage users</Link>
            <Link className="menu-item" href="/app/setup" onClick={close}><Building2 size={15} /> Company setup</Link>
          </>}
          {me?.auth && (
            <>
              <div className="menu-sep" />
              <a className="menu-item" href="/auth/signout"><LogOut size={15} /> Sign out</a>
            </>
          )}
        </div>
      )}
    </div>
  );
}
