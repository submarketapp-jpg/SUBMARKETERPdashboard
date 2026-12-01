// lib/rails.ts — shared state for the double sidebar (icon rail + side
// rail). ONE control, and it lives INSIDE the sidebar — the ACML's top-left
// square on the side rail while it is open, and (because the side rail is
// hidden when collapsed) the same control waiting at the bottom of the icon
// rail. Nothing sidebar-related sits in the header. The sidebar is ALWAYS
// collapsed by default — it only opens on a person's click of that icon,
// and every fresh page load starts collapsed again (nothing is persisted).
// The html.rail-collapsed class does the hiding (see globals.css) and is
// applied by the store's class-sync effect.
"use client";

import { useEffect, useSyncExternalStore } from "react";

export type RailState = "open" | "side-collapsed";

let state: RailState = "side-collapsed";
const listeners = new Set<() => void>();

export function applyRailsClasses(r: RailState): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("rail-collapsed", r !== "open");
  // Legacy class from the old in-rail collapse buttons — always scrub it.
  document.documentElement.classList.remove("rails-collapsed");
}

export function setRails(next: RailState): void {
  state = next;
  for (const l of listeners) l();
}

// The one sidebar toggle (inside the sidebar, never the header):
// collapsed opens the sidebar, open collapses it.
export function toggleRails(): void {
  setRails(state === "open" ? "side-collapsed" : "open");
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getSnapshot(): RailState {
  return state;
}

// Constant and identical to the initial client state ("side-collapsed") —
// the server-rendered markup hydrates identically, no flash, no mismatch.
function getServerSnapshot(): RailState {
  return "side-collapsed";
}

export function useRails(): [RailState, typeof setRails] {
  const r = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [r, setRails];
}

// Keeps the html class in sync with the rail state (mount + every change).
// Mounted by the Sidebar, the one component that owns both rails.
export function useRailsClasses(): void {
  const [r] = useRails();
  useEffect(() => {
    applyRailsClasses(r);
  }, [r]);
}
