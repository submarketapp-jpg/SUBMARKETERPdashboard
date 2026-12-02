"use client";
// Helpdesk agent ticket view (Frappe Helpdesk parity): conversation thread
// on the left with a Reply / Comment composer, ticket details on the right.
// Status, priority, type, team, customer and contact save immediately on
// change, the same way the Helpdesk agent UI behaves.
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, Mail, MessageSquare, Clock, User } from "lucide-react";
import FormView from "@/components/desk/FormView";
import { Control, useMeta, type Doc } from "@/components/desk/controls";
import { api, useApi, invalidate, ago, fmtDate, initials, Pill, Loading, ErrorBox, useToast } from "@/components/ui";

type Comment = { id: string; owner: string; content: string; created_at: string };
const SIDE = ["status", "priority", "ticket_type", "agent_group", "customer", "contact", "raised_by", "source", "response_by", "resolution_by"];
const DT = "HD Ticket";

export default function HdTicket({ name }: { doctype: string; name: string | null }) {
  if (!name) return <FormView doctype={DT} name={null} title="New support ticket" />;
  return <Ticket name={name} />;
}

function Ticket({ name }: { name: string }) {
  const toast = useToast();
  const docUrl = `/api/doc/${encodeURIComponent(DT)}/${encodeURIComponent(name)}`;
  const { data, error, reload } = useApi<{ doc: Doc }>(docUrl);
  const { data: meta } = useMeta(DT);
  const cUrl = `/api/comments?doctype=${encodeURIComponent(DT)}&name=${encodeURIComponent(name)}`;
  const comments = useApi<{ comments: Comment[] }>(cUrl);
  const [mode, setMode] = useState<"reply" | "comment">("reply");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (error) return <div className="page"><ErrorBox error={error} /></div>;
  if (!data || !meta) return <div className="page"><Loading rows={8} /></div>;
  const doc = data.doc;
  const fields = SIDE.map((k) => meta.fields.find((f) => f.fieldname === k)).filter(Boolean) as typeof meta.fields;

  const patch = async (k: string, v: unknown) => {
    try { await api(docUrl, { method: "PATCH", json: { [k]: v } }); invalidate(`/api/doc/${encodeURIComponent(DT)}`); reload(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const prefix = mode === "reply" ? "[Reply] " : "";
      await api("/api/comments", { method: "POST", json: { doctype: DT, name, content: prefix + text.trim() } });
      if (mode === "reply" && (doc.status === "Open" || !doc.status)) await api(docUrl, { method: "PATCH", json: { status: "Replied" } }).catch(() => {});
      setText(""); comments.reload(); reload();
      toast(mode === "reply" ? "Reply sent" : "Comment added", "ok");
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const thread = comments.data?.comments ?? [];

  return (
    <div className="page wide">
      <div className="crumbs"><Link href="/app/hd-ticket"><ChevronLeft size={13} style={{ verticalAlign: -2 }} /> Support tickets</Link></div>
      <div className="page-head">
        <div>
          <h1>#{name} · {String(doc.subject ?? "Untitled ticket")}</h1>
          <div className="sub"><Pill s={doc.status}>{String(doc.status ?? "Open")}</Pill> {doc.priority ? <> · {String(doc.priority)} priority</> : null} · opened {fmtDate(doc.opening_date ?? doc.creation)}</div>
        </div>
        <div className="head-actions">
          {doc.status !== "Resolved" && <button className="btn" onClick={() => patch("status", "Resolved")}>Mark resolved</button>}
          {doc.status !== "Closed" && <button className="btn primary" onClick={() => patch("status", "Closed")}>Close ticket</button>}
          <Link className="btn ghost" href={`/app/hd-ticket/${encodeURIComponent(name)}?desk=1`}>Full form</Link>
        </div>
      </div>
      <div className="ticket-shell" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 320px", gap: 16, alignItems: "start" }}>
        <div className="card" style={{ display: "flex", flexDirection: "column", minHeight: 480 }}>
          <ul className="ticket-thread" style={{ listStyle: "none", margin: 0, padding: 16, display: "grid", gap: 14, flex: 1 }}>
            <Msg who={String(doc.raised_by ?? doc.owner ?? "Customer")} when={doc.creation} kind="email" body={String(doc.description ?? "").replace(/<[^>]+>/g, " ") || "(no description)"} />
            {thread.map((c) => {
              const reply = c.content.startsWith("[Reply] ");
              return <Msg key={c.id} who={c.owner} when={c.created_at} kind={reply ? "reply" : "comment"} body={reply ? c.content.slice(8) : c.content} />;
            })}
          </ul>
          <div style={{ borderTop: "1px solid var(--line)", padding: 12 }}>
            <div role="tablist" className="seg" style={{ display: "inline-flex", gap: 4, marginBottom: 8 }}>
              <button role="tab" aria-selected={mode === "reply"} className={`btn sm ${mode === "reply" ? "primary" : "ghost"}`} onClick={() => setMode("reply")}><Mail size={14} /> Reply</button>
              <button role="tab" aria-selected={mode === "comment"} className={`btn sm ${mode === "comment" ? "primary" : "ghost"}`} onClick={() => setMode("comment")}><MessageSquare size={14} /> Internal comment</button>
            </div>
            <textarea className="textarea" rows={4} aria-label={mode === "reply" ? "Reply to customer" : "Internal comment"} placeholder={mode === "reply" ? `Reply to ${String(doc.raised_by ?? "the customer")}` : "Only your team sees comments"} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{mode === "reply" ? "Send reply" : "Add comment"}</button>
            </div>
          </div>
        </div>
        <aside className="card card-pad" aria-label="Ticket details">
          <h3 className="card-title mb8">Ticket details</h3>
          <div style={{ display: "grid", gap: 10 }}>
            {fields.map((f) => (
              <div key={f.fieldname}>
                <label className="label" htmlFor={`hd-${f.fieldname}`}>{f.label || f.fieldname}</label>
                <Control id={`hd-${f.fieldname}`} f={{ ...f, reqd: false }} doc={doc} value={doc[f.fieldname] ?? ""} onChange={(v) => patch(f.fieldname, v === "" ? null : v)} readOnly={!!f.read_only} />
              </div>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 14, display: "grid", gap: 4 }}>
            <div><Clock size={12} style={{ verticalAlign: -2 }} /> First response: {doc.first_responded_on ? fmtDate(doc.first_responded_on) : "pending"}</div>
            <div><User size={12} style={{ verticalAlign: -2 }} /> Last updated {ago(doc.modified)}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Msg({ who, when, kind, body }: { who: string; when: unknown; kind: "email" | "reply" | "comment"; body: string }) {
  const bg = kind === "comment" ? "var(--amber-bg, #fff8e6)" : kind === "reply" ? "var(--surface-2, #f6f6f4)" : "#fff";
  return (
    <li style={{ display: "flex", gap: 10 }}>
      <span className="avatar" style={{ width: 30, height: 30, fontSize: 11, flex: "none", display: "inline-flex" }}>{initials(who)}</span>
      <div style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 8, padding: "10px 12px", background: bg }}>
        <div className="small" style={{ display: "flex", gap: 8, marginBottom: 4 }}><b>{who}</b><span className="muted">{kind === "comment" ? "commented" : kind === "reply" ? "replied" : "wrote"} · {ago(when)}</span></div>
        <div style={{ whiteSpace: "pre-wrap" }}>{body}</div>
      </div>
    </li>
  );
}
