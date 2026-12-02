"use client";
// Settings → Account (profile, sign-in, portal, verification) and
// Settings → Upgrade (switch between the homeowner portal and the investor
// workspace, add properties). Upgrades live here, never in onboarding.
import Link from "next/link";
import { useState } from "react";
import { ShieldCheck, KeyRound, Home, Building2, Plus, Check, LogOut, ArrowRight } from "lucide-react";
import { api, useApi, useToast, ErrorBox, Loading, Pill, fmtDate } from "@/components/ui";
import { authOn, supabaseBrowser } from "@/lib/supabase-browser";

type Me = {
  persona: string; onboarded_at: string | null; kyc: Record<string, string>;
  user: { id: string; email: string; name?: string }; workspace: { name: string; kind?: string } | null; workspaces: { id: string; name: string }[]; auth: boolean;
};
const KYC: [string, string][] = [["identity", "Identity"], ["aml", "Background & source of funds"], ["investor", "Investor status"], ["seller", "Seller authority"], ["entity", "Entity & beneficial owners"]];

export default function Account() {
  const me = useApi<Me>("/api/me");
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!me.data) return <div className="page"><ErrorBox error={me.error} /><Loading /></div>;
  const m = me.data;
  const changePw = async () => {
    setErr(null);
    if (pw.length < 8) return setErr("Use at least 8 characters");
    if (pw !== pw2) return setErr("The passwords don't match");
    try {
      const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
      if (error) throw error;
      toast("Password updated");
      setPw(""); setPw2("");
    } catch (e) { setErr((e as Error).message); }
  };
  const signOut = async () => {
    if (authOn) await supabaseBrowser().auth.signOut();
    location.href = "/";
  };
  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <header className="hs-head"><div><div className="small muted">Settings</div><h1 className="h-page" style={{ margin: 0 }}>Account</h1></div></header>
      <div style={{ display: "grid", gap: 16 }}>
        <section className="card card-pad">
          <h2 className="h-card">Profile</h2>
          <dl className="hs-facts">
            <div><dt>Name</dt><dd>{m.user.name || "—"}</dd></div>
            <div><dt>Email</dt><dd>{m.user.email}</dd></div>
            <div><dt>Workspace</dt><dd>{m.workspace?.name ?? "—"}</dd></div>
            <div><dt>Portal</dt><dd>{m.persona === "homeowner" ? "Homeowner (buy & sell)" : "Investor workspace"}</dd></div>
            <div><dt>Member since</dt><dd>{fmtDate(m.onboarded_at)}</dd></div>
          </dl>
          <Link className="btn sm" href="/app/settings/upgrade">Change portal or upgrade <ArrowRight size={14} /></Link>
        </section>

        <section className="card card-pad">
          <div className="row-flex" style={{ justifyContent: "space-between" }}>
            <h2 className="h-card"><ShieldCheck size={16} /> Verification</h2>
            <Link className="btn sm primary" href="/app/verify">Open verification</Link>
          </div>
          <p className="small muted">Required before you can accept offers, invest in Reg D or Reg CF offerings, or receive funds. We keep only the last four digits of tax and ID numbers.</p>
          <table className="tbl"><tbody>
            {KYC.map(([k, l]) => <tr key={k}><td>{l}</td><td className="r"><Pill s={m.kyc[k] ?? "Not started"}>{m.kyc[k] ? m.kyc[k].replace(/_/g, " ") : "Not started"}</Pill></td></tr>)}
          </tbody></table>
        </section>

        {m.auth && (
          <section className="card card-pad">
            <h2 className="h-card"><KeyRound size={16} /> Password</h2>
            <ErrorBox error={err} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 12, alignItems: "end", marginTop: 10 }}>
              <div className="field"><label htmlFor="pw1">New password</label><input id="pw1" type="password" className="input" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
              <div className="field"><label htmlFor="pw2">Confirm</label><input id="pw2" type="password" className="input" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
              <button className="btn primary" onClick={changePw}>Update</button>
            </div>
          </section>
        )}
        <section className="card card-pad row-flex" style={{ justifyContent: "space-between" }}>
          <div><b>Sign out</b><div className="small muted">Ends your session on this device.</div></div>
          <button className="btn" onClick={signOut}><LogOut size={15} /> Sign out</button>
        </section>
      </div>
    </div>
  );
}

export function Upgrade() {
  const me = useApi<Me>("/api/me");
  const toast = useToast();
  const [err, setErr] = useState<string | null>(null);
  if (!me.data) return <div className="page"><ErrorBox error={me.error} /><Loading /></div>;
  const cur = me.data.persona;
  const switchTo = async (persona: string) => {
    try {
      await api("/api/onboarding", { method: "PATCH", json: { persona } });
      toast(persona === "investor" ? "Switching to the investor workspace" : "Switching to the homeowner portal");
      location.href = "/app";
    } catch (e) { setErr((e as Error).message); }
  };
  const plans = [
    { key: "homeowner", icon: <Home size={20} />, title: "Homeowner portal", text: "Sell your home, review and counter offers, manage contracts to closing, and shop for your next place.", items: ["Home sale workspace", "Offers & counter-offers", "Closing checklist", "Home search & loan pre-qualification"] },
    { key: "investor", icon: <Building2 size={20} />, title: "Investor workspace", text: "The full Submarket ERP: deal pipeline, property records, lending, accounting, capital raising and reporting.", items: ["Find deals map with distress signals", "Portfolio & property management", "Loans, funding & investor relations", "Full accounting & reports"] },
  ];
  return (
    <div className="page" style={{ maxWidth: 1000 }}>
      <header className="hs-head"><div><div className="small muted">Settings</div><h1 className="h-page" style={{ margin: 0 }}>Upgrade & portals</h1></div></header>
      <ErrorBox error={err} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        {plans.map((p) => (
          <section key={p.key} className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10, borderColor: cur === p.key ? "#1c1917" : undefined }}>
            <div className="row-flex" style={{ justifyContent: "space-between" }}><h2 className="h-card">{p.icon} {p.title}</h2>{cur === p.key && <Pill s="Active">Current</Pill>}</div>
            <p className="small muted" style={{ margin: 0 }}>{p.text}</p>
            <ul className="hs-list">{p.items.map((i) => <li key={i}><Check size={14} /> {i}</li>)}</ul>
            <div style={{ marginTop: "auto" }}>
              {cur === p.key ? <button className="btn" disabled>You're here</button> : <button className="btn primary" onClick={() => switchTo(p.key)}>Switch to {p.title.toLowerCase()}</button>}
            </div>
          </section>
        ))}
      </div>
      <section className="card card-pad" style={{ marginTop: 16 }}>
        <h2 className="h-card">More properties</h2>
        <p className="small muted">Own more than one home or rental? Add each one — every property gets its own sale workspace, documents and offers.</p>
        <div className="row-flex"><Link className="btn" href="/app/sell?add=1"><Plus size={15} /> Add a property</Link><Link className="btn ghost" href="/app/sell">Go to my home sale</Link></div>
      </section>
    </div>
  );
}
