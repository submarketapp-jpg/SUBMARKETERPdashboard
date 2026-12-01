// lib/rails.ts — shared state for the double sidebar (icon rail + side
// rail), so the Sidebar rails and the TopBar toggle button read and write
// the same state across components. The choice persists in localStorage;
// the html.rail-collapsed / html.rails-collapsed classes do the hiding
// (see globals.css). useSyncExternalStore keeps every subscriber in sync.
// Hydration: the server always renders the rails open — the client store
// may already hold a collapsed state from localStorage, so React first
// hydrates with the constant server snapshot, then re-renders with the
// real one, and the html classes are applied from an effect (after
// hydration) — never at module init, which would mismatch the
// server-rendered <html> attributes.
"use client";

import { useEffect, useSyncExternalStore } from "react";

export type RailState = "open" | "side-collapsed" | "all-collapsed";

const KEY = "submarket-rails";

let state: RailState = "open";
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "side-collapsed" || saved === "all-collapsed") state = saved;
  } catch {
    // storage unavailable — rails stay open
  }
}

export function applyRailsClasses(r: RailState): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("rail-collapsed", r !== "open");
  document.documentElement.classList.toggle("rails-collapsed", r === "all-collapsed");
}

export function setRails(next: RailState): void {
  state = next;
  try {
    window.localStorage.setItem(KEY, state);
  } catch {
    // ignore
  }
  for (const l of listeners) l();
}

// The TopBar toggle: open hides both rails, anything collapsed reopens them.
export function toggleRails(): void {
  setRails(state === "open" ? "all-collapsed" : "open");
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getSnapshot(): RailState {
  return state;
}

// Constant: the server never renders a collapsed rail tree.
function getServerSnapshot(): RailState {
  return "open";
}

export function useRails(): [RailState, typeof setRails] {
  const r = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [r, setRails];
}

// Keeps the html classes in sync with the rail state (mount + every
// change). Mounted by the Sidebar, the one component that owns both rails.
export function useRailsClasses(): void {
  const [r] = useRails();
  useEffect(() => {
    applyRailsClasses(r);
  }, [r]);
}
