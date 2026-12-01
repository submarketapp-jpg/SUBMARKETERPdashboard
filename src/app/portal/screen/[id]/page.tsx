// app/portal/screen/[id]/page.tsx — the mapping page for one portal screen:
// what this app actually does with it (live route, generic DocType view,
// or no dedicated workflow yet). Never a fake screen.
"use client";

import { use } from "react";
import Link from "next/link";
import { PORTAL_DOMAINS } from "@/lib/nav";
import { screenStatus } from "@/lib/portal-screens";

export default function PortalScreenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const screenId = decodeURIComponent(id);
  let label = screenId;
  let domain = "";
  let group = "";
  for (const d of PORTAL_DOMAINS) {
    for (const g of d.groups) {
      for (const s of g.screens) {
        if (s.id === screenId) {
          label = s.label;
          domain = d.label;
          group = g.name;
        }
      }
    }
  }
  const m = screenStatus(screenId);
  return (
    <div>
      <p className="muted small"><Link href="/">← Dashboard</Link></p>
      <h1>{label}</h1>
      <p className="muted">{domain}{group ? ` · ${group}` : ""}</p>
      <div className="card">
        <h2>Status: {m.status}</h2>
        {m.status === "live" && (
          <>
            <p>This screen has a working route against live data.</p>
            <p><Link href={m.route} className="btn primary">Open it →</Link></p>
          </>
        )}
        {m.status === "mapped" && (
          <>
            <p>No dedicated workflow yet — it opens the generic document view for its DocType, which works end to end.</p>
            <p><Link href={m.route} className="btn primary">Open {m.doctype} →</Link></p>
          </>
        )}
        {m.status === "unmapped" && (
          <>
            <p>No dedicated workflow in this build. The DocType catalog has every DocType this screen could be built on.</p>
            <p><Link href="/frappe" className="btn primary">Browse the DocType catalog →</Link></p>
          </>
        )}
        {m.note && <p className="muted small">{m.note}</p>}
        {m.doctype && <p className="small">DocType: <Link href={`/doc/${encodeURIComponent(m.doctype)}`}>{m.doctype}</Link></p>}
      </div>
    </div>
  );
}
