"use client";
// Manage users — QuickBooks' Settings → Manage users over app_member /
// app_invite (Frappe User + Has Role, simplified to workspace roles).
// ?invite=1 opens the invite drawer straight from the "+" Create menu.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { UserPlus, Trash2, Copy, ShieldCheck } from "lucide-react";
import { api, useApi, Loading, ErrorBox, Drawer, useToast, initials, fmtDate, Pill } from "@/components/ui";

type Member = { user_id: string; email: string; full_name: string | null; role: string; created_at: string };
type Invite = { id: string; email: string; role: string; invited_by: string; created_at: string };
const ROLES: { v: string; l: string; d: string }[] = [
  { v: "admin", l: "Admin", d: "Full access, including company settings, users and closing the books." },
  { v: "member", l: "Standard", d: "Create and edit transactions, deals, loans and contacts. No settings or user management." },
  { v: "viewer", l: "Reports only", d: "Read-only access to dashboards and reports." },
];
const roleLabel = (r: string) => (r === "owner" ? "Primary admin" : ROLES.find((x) => x.v === r)?.l ?? r);

export default function Users() {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ members: Member[]; invites: Invite[] }>("/api/members");
  const { data: me } = useApi<{ user: { email: string; role: string } }>("/api/me");
  const open = sp.get("invite") === "1";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const canManage = me && ["owner", "admin"].includes(me.user.role);
  const close = () => { setErr(null); setEmail(""); router.replace("/app/settings/users"); };
  const invite = async () => {
    setBusy(true); setErr(null);
    try { await api("/api/members", { method: "POST", json: { email, role } }); toast(`Invite created for ${email}`); reload(); close(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const changeRole = async (user_id: string, r: string) => {
    try { await api("/api/members", { method: "PATCH", json: { user_id, role: r } }); reload(); toast("Role updated"); } catch (e) { toast((e as Error).message, "error"); }
  };
  const remove = async (qs: string, label: string) => {
    if (!confirm(`Remove ${label}?`)) return;
    try { await api(`/api/members?${qs}`, { method: "DELETE" }); reload(); toast("Removed"); } catch (e) { toast((e as Error).message, "error"); }
  };
  const [signup, setSignup] = useState("/signup");
  useEffect(() => setSignup(`${window.location.origin}/signup`), []);
  const rows = (data?.members ?? []).filter((m) => !q || `${m.email} ${m.full_name ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div><h1>Manage users</h1><div className="sub">Invite your team, accountant or lending partners and choose what they can see.</div></div>
        {canManage && <button className="btn primary" onClick={() => router.replace("/app/settings/users?invite=1")}><UserPlus size={15} /> Add user</button>}
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading rows={5} />}
      {data && (
        <>
          <div className="row-flex" style={{ marginBottom: 12 }}>
            <input className="input" style={{ maxWidth: 280 }} placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
            <span className="small muted">{data.members.length} user{data.members.length === 1 ? "" : "s"}</span>
          </div>
          <div className="card table-wrap">
            <table className="tbl">
              <thead><tr><th>Name</th><th>Email</th><th>User type</th><th>Added</th><th /></tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.user_id}>
                    <td><span className="row-flex"><span className="avatar sm">{initials(m.full_name || m.email)}</span>{m.full_name || m.email.split("@")[0]}</span></td>
                    <td>{m.email}</td>
                    <td>{m.role === "owner" || !canManage ? <span className="row-flex">{m.role === "owner" && <ShieldCheck size={14} color="var(--green)" />}{roleLabel(m.role)}</span> : (
                      <select className="input sm" value={m.role} onChange={(e) => changeRole(m.user_id, e.target.value)} aria-label={`Role for ${m.email}`}>{ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select>
                    )}</td>
                    <td>{fmtDate(m.created_at)}</td>
                    <td className="right">{canManage && m.role !== "owner" && m.email !== me?.user.email && <button className="icon-btn" aria-label={`Remove ${m.email}`} onClick={() => remove(`user_id=${m.user_id}`, m.email)}><Trash2 size={15} /></button>}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="muted">No users match.</td></tr>}
              </tbody>
            </table>
          </div>
          {data.invites.length > 0 && (
            <>
              <h3 className="card-title" style={{ margin: "24px 0 10px" }}>Pending invites</h3>
              <div className="card table-wrap">
                <table className="tbl">
                  <thead><tr><th>Email</th><th>User type</th><th>Invited by</th><th>Sent</th><th /></tr></thead>
                  <tbody>{data.invites.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email} <Pill s="Pending">Pending</Pill></td><td>{roleLabel(i.role)}</td><td>{i.invited_by}</td><td>{fmtDate(i.created_at)}</td>
                      <td className="right">{canManage && <button className="icon-btn" aria-label={`Cancel invite for ${i.email}`} onClick={() => remove(`invite=${i.id}`, `the invite for ${i.email}`)}><Trash2 size={15} /></button>}</td>
                    </tr>))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      {open && (
        <Drawer title="Add a user" onClose={close} footer={<><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={busy || !email} onClick={invite}>{busy ? "Saving…" : "Send invite"}</button></>}>
          <div className="stack">
            {err && <div className="alert error" role="alert">{err}</div>}
            {!canManage && me && <div className="alert">Only admins can add users.</div>}
            <label className="field"><span className="field-label">Email <span className="req">*</span></span><input className="input" type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <div className="field-label">User type</div>
            {ROLES.map((r) => (
              <label key={r.v} className={`role-opt ${role === r.v ? "on" : ""}`}>
                <input type="radio" name="role" checked={role === r.v} onChange={() => setRole(r.v)} />
                <span><strong>{r.l}</strong><span className="small muted">{r.d}</span></span>
              </label>
            ))}
            <div className="notice small">
              They join this workspace automatically the first time they sign up or sign in with this email. Share the sign-up link:
              <div className="row-flex" style={{ marginTop: 6 }}><code className="small" style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{signup}</code>
                <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(signup); toast("Link copied"); }}><Copy size={13} /> Copy</button></div>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}
