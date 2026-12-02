"use client";
// Sign in / Sign up / Reset password — Supabase Auth (email + password,
// email magic link, password reset). With Supabase unset (local dev) the app
// runs as a single local administrator and these pages say so.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Mail, CheckCircle2 } from "lucide-react";
import { authOn, supabaseBrowser } from "@/lib/supabase-browser";

type Mode = "login" | "signup" | "reset" | "update";
const ROLES = [["investor", "Investor / buyer"], ["operator", "Operator / flipper"], ["lender", "Lender"], ["seller", "Seller"], ["broker", "Agent / broker"]];

export default function Auth({ mode }: { mode: Mode }) {
  const sp = useSearchParams();
  const router = useRouter();
  const next = sp.get("next") || "/app";
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState(sp.get("role") || "investor");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(sp.get("error"));
  const [sent, setSent] = useState<string | null>(null);
  const [m, setM] = useState<Mode>(mode);
  const [noAccess, setNoAccess] = useState<string | null>(null);
  useEffect(() => { if (sp.get("signed_out")) setSent(null); }, [sp]);
  const cb = (to: string) => `${window.location.origin}/auth/callback?next=${encodeURIComponent(to)}`;

  const afterSignIn = async () => {
    const r = await fetch("/api/me", { cache: "no-store" });
    if (r.status === 401) { setNoAccess(email); return; }
    router.replace(next);
    router.refresh();
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (m === "login") {
        const { error } = await sb.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
        await afterSignIn();
      } else if (m === "signup") {
        if (pw.length < 8) throw new Error("Use at least 8 characters for your password");
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: cb("/app"), data: { full_name: name, company, role } } });
        if (error) throw error;
        if (data.session) await afterSignIn(); else setSent(`We sent a confirmation link to ${email}. Open it to finish creating your account.`);
      } else if (m === "reset") {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: cb("/reset-password") });
        if (error) throw error;
        setSent(`If ${email} has an account, a reset link is on its way.`);
      } else {
        if (pw.length < 8) throw new Error("Use at least 8 characters for your password");
        const { error } = await sb.auth.updateUser({ password: pw });
        if (error) throw error;
        router.replace("/app");
      }
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };
  const magic = async () => {
    if (!email) { setErr("Enter your email first"); return; }
    setErr(null); setBusy(true);
    try {
      const { error } = await supabaseBrowser().auth.signInWithOtp({ email, options: { emailRedirectTo: cb(next), shouldCreateUser: false } });
      if (error) throw error;
      setSent(`Check ${email} for a sign-in link.`);
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };

  const title = { login: "Sign in", signup: "Create your account", reset: "Reset your password", update: "Choose a new password" }[m];
  return (
    <div className="auth">
      <aside className="auth-brand" aria-hidden>
        <Link href="/" className="auth-logo"><span className="auth-mark">S</span> Submarket</Link>
        <div>
          <h2>One operating system for real estate.</h2>
          <p>Deals, properties, lending, accounting and your team — priced, financed and closed in one place.</p>
          <ul>
            <li><CheckCircle2 size={16} /> Property map with distress signals and comps</li>
            <li><CheckCircle2 size={16} /> Loan applications, underwriting and servicing</li>
            <li><CheckCircle2 size={16} /> Books that close: invoices, bills, banking and reports</li>
          </ul>
        </div>
        <div className="small">© {new Date().getFullYear()} Submarket</div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <Link href="/" className="auth-logo mobile"><span className="auth-mark">S</span> Submarket</Link>
          <h1>{title}</h1>
          {!authOn && (
            <div className="notice">
              Sign-in isn&apos;t configured on this server, so you&apos;re working as the local administrator. Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to require accounts.
              <div style={{ marginTop: 10 }}><Link className="btn primary" href={next}>Continue to Submarket</Link></div>
            </div>
          )}
          {noAccess ? (
            <div className="stack">
              <div className="notice warn">You&apos;re signed in as <strong>{noAccess}</strong>, but this email doesn&apos;t belong to a workspace yet. Ask an admin to invite you from Settings → Manage users, then sign in again.</div>
              <a className="btn" href="/auth/signout">Sign out</a>
            </div>
          ) : sent ? (
            <div className="stack">
              <div className="notice"><Mail size={16} style={{ verticalAlign: -3 }} /> {sent}</div>
              <button className="link" onClick={() => { setSent(null); setM("login"); }}>Back to sign in</button>
            </div>
          ) : authOn && (
            <form className="stack" onSubmit={submit} noValidate>
              {err && <div className="alert error" role="alert">{err}</div>}
              {m === "signup" && (
                <>
                  <label className="field"><span className="field-label">Full name</span><input className="input lg" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></label>
                  <label className="field"><span className="field-label">Company <span className="muted">(optional)</span></span><input className="input lg" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
                  <label className="field"><span className="field-label">I&apos;m mainly a…</span>
                    <select className="input lg" value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                </>
              )}
              {m !== "update" && <label className="field"><span className="field-label">Email</span><input className="input lg" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required /></label>}
              {m !== "reset" && (
                <label className="field"><span className="field-label">{m === "update" ? "New password" : "Password"}</span>
                  <span className="pw-wrap"><input className="input lg" type={show ? "text" : "password"} autoComplete={m === "login" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} required />
                    <button type="button" className="icon-btn" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
                  {m !== "login" && <span className="desc">At least 8 characters.</span>}
                </label>
              )}
              {m === "login" && <div className="row-flex" style={{ justifyContent: "space-between" }}><button type="button" className="link small" onClick={() => setM("reset")}>Forgot password?</button><button type="button" className="link small" onClick={magic}>Email me a sign-in link</button></div>}
              <button className="btn primary lg" disabled={busy || (m !== "update" && !email)}>{busy ? "Please wait…" : { login: "Sign in", signup: "Create account", reset: "Send reset link", update: "Save password" }[m]}</button>
              {m === "signup" && <p className="small muted">By creating an account you agree to the Terms of Service and Privacy Policy.</p>}
            </form>
          )}
          <div className="auth-switch small">
            {m === "login" ? <>New to Submarket? <Link href={`/signup${sp.toString() ? `?${sp}` : ""}`}>Create an account</Link></>
              : m === "signup" ? <>Already have an account? <Link href="/login">Sign in</Link></>
              : <button className="link" onClick={() => setM("login")}>Back to sign in</button>}
          </div>
        </div>
      </main>
    </div>
  );
}
