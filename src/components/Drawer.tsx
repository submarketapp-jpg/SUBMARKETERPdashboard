// components/Drawer.tsx — the portal's drawer behavior, built in: a scrim
// plus a 600px right panel with a 64px head (title + sub + close), a
// scrollable body and a neutral foot with the actions on the right. It
// opens with the slide-in animation, closes on the scrim, on Escape and on
// the ✕ button, and the closed drawer is display:none so its controls are
// fully out of the accessibility tree until opened.
"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export default function Drawer({
  open,
  onClose,
  title,
  sub,
  children,
  foot,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  children: React.ReactNode;
  foot?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      <div
        className={`drawer-scrim${open ? " open" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`drawer${open ? " open" : ""}`}
        role="dialog"
        aria-modal={open ? "true" : undefined}
        aria-label={title}
        aria-hidden={!open}
      >
        <div className="drawer-head">
          <div>
            <h2 className="drawer-title">{title}</h2>
            {sub && <div className="drawer-sub">{sub}</div>}
          </div>
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close drawer">
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {foot && <div className="drawer-foot">{foot}</div>}
      </aside>
    </>
  );
}
