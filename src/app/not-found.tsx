import Link from "next/link";
export const metadata = { title: "Page not found — Submarket" };
export default function NotFound() {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg, #f4f5f8)" }}>
      <div className="card card-pad" style={{ maxWidth: 460, textAlign: "center" }}>
        <div style={{ fontSize: 48, fontWeight: 700, color: "var(--blue)" }}>404</div>
        <h1 style={{ fontSize: 22, margin: "6px 0 8px" }}>We can&apos;t find that page</h1>
        <p className="muted">The link may be old, or the record was deleted or renamed.</p>
        <div className="row-flex" style={{ justifyContent: "center", marginTop: 18 }}>
          <Link className="btn" href="/">Submarket home</Link>
          <Link className="btn primary" href="/app">Go to dashboard</Link>
        </div>
      </div>
    </div>
  );
}
