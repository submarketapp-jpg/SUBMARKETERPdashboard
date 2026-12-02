"use client";
// components/ui.tsx — primitives shared by every screen: data hooks against
// /api, toasts, popovers that close on outside click / Escape, drawers and
// modals with focus handling, money + date helpers (cents in, dollars out).
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export function wsSlug(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("ws") ?? "";
}

export async function api<T = unknown>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = opts;
  const res = await fetch(path, {
    ...rest,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    headers: { "content-type": "application/json", ...(wsSlug() ? { "x-workspace": wsSlug() } : {}), ...(rest.headers ?? {}) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/me")) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  if (!res.ok) {
    const e = new Error((data as { error?: string }).error ?? `Request failed (${res.status})`) as Error & { body?: unknown; status?: number };
    e.body = data;
    e.status = res.status;
    throw e;
  }
  return data as T;
}

const cache = new Map<string, unknown>();
const listeners = new Set<(key: string) => void>();
export function invalidate(prefix: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
  for (const l of listeners) l(prefix);
}

export function useApi<T = unknown>(path: string | null) {
  const [data, setData] = useState<T | undefined>(path ? (cache.get(path) as T | undefined) : undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path) && !cache.has(path ?? ""));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const l = (prefix: string) => {
      if (path && path.startsWith(prefix)) setTick((t) => t + 1);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [path]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setLoading(!cache.has(path));
    if (cache.has(path)) setData(cache.get(path) as T);
    api<T>(path)
      .then((d) => {
        if (!live) return;
        cache.set(path, d);
        setData(d);
        setError(null);
      })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => {
    if (path) {
      cache.delete(path);
      setTick((t) => t + 1);
    }
  }, [path]);
  return { data, error, loading, reload, setData };
}

// ── money / dates ──────────────────────────────────────────────────────
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (cents: unknown) => usd.format(Number(cents ?? 0) / 100 || 0);
export const money0 = (cents: unknown) => usd0.format(Number(cents ?? 0) / 100 || 0);
export const toCents = (dollars: string | number) => Math.round(Number(String(dollars).replace(/[$,\s]/g, "")) * 100) || 0;
export const toDollars = (cents: unknown) => (cents === null || cents === undefined || cents === "" ? "" : (Number(cents) / 100).toFixed(2));
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00");
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
};
export function fmtDate(v: unknown) {
  if (!v) return "";
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split("-");
  if (!d) return s;
  return `${Number(m)}/${Number(d)}/${y.slice(2)}`;
}
export function ago(v: unknown) {
  const t = new Date(String(v)).getTime();
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(v);
}
export function initials(s: string) {
  return s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "?";
}

// Frappe status → QuickBooks pill color
export function statusColor(s: unknown): string {
  const v = String(s ?? "").toLowerCase();
  if (/paid|completed|closed|active|approved|converted|won|submitted|disbursed|ordered|accepted|open$/.test(v) && !/unpaid|partly/.test(v)) return v === "open" ? "blue" : "green";
  if (/overdue|rejected|lost|cancel|expired|failed|bad/.test(v)) return "red";
  if (/partly|partial|pending|hold|review|working|in progress|sanctioned/.test(v)) return "amber";
  if (/unpaid|draft|not started|to bill|to deliver/.test(v)) return v === "draft" ? "gray" : "orange";
  return "gray";
}
export function Pill({ s, children }: { s?: unknown; children?: ReactNode }) {
  const label = children ?? String(s ?? "");
  if (!label) return null;
  return <span className={`pill ${statusColor(s ?? label)}`}>{label}</span>;
}
export function docStatus(doc: Record<string, unknown>) {
  if (doc.docstatus === 2) return "Cancelled";
  if (doc.status) return String(doc.status);
  if (doc.docstatus === 1) return "Submitted";
  return "Draft";
}

// ── toasts ─────────────────────────────────────────────────────────────
type Toast = { id: number; text: string; kind?: "error" | "ok" };
const ToastCtx = createContext<(text: string, kind?: "error" | "ok") => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind?: "error" | "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ── outside click / escape ─────────────────────────────────────────────
export function useDismiss<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const t = setTimeout(() => document.addEventListener("mousedown", down), 0);
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  return ref;
}

export function Menu({ label, children, align = "left", className = "btn", icon }: { label: ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; className?: string; icon?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-flex" }}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
        {icon}
      </button>
      {open && (
        <div className="popover" role="menu" style={{ top: "calc(100% + 4px)", [align]: 0 }}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function Drawer({ title, onClose, children, footer, wide, side = "right" }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; side?: "right" | "left" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside ref={ref} tabIndex={-1} className={`drawer ${wide ? "wide" : ""} ${side === "left" ? "left" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </>
  );
}

export function Modal({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true">
        <div className="drawer-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </div>
    </>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <span className="ico">{icon}</span>}
      <h3>{title}</h3>
      {text && <p style={{ maxWidth: 440, margin: "0 auto 16px" }}>{text}</p>}
      {action}
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function ErrorBox({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return <div className="alert error" role="alert">{error}</div>;
}
