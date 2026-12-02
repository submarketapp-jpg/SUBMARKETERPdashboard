"use client";
// Messages — two-pane inbox (conversation list | thread), like a help desk
// agent view. Threads can reference a record (ref_doctype/ref_name) so an
// offer, property or loan conversation links straight back to it.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, PenSquare, Send, MessageSquare, ArrowUpRight } from "lucide-react";
import { api, useApi, ago, initials, Empty, ErrorBox, useToast } from "@/components/ui";
import { docHref } from "@/nav";

type Thread = { id: string; created_at?: string; subject: string; ref_doctype: string | null; ref_name: string | null; created_by: string; last_at: string; last_body: string; last_sender: string; n: number };
type Msg = { id: string; sender: string; body: string; created_at: string };

export default function Messages() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const list = useApi<Thread[]>(`/api/messages${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  const me = useApi<{ user: { email: string } }>("/api/me");
  const sel = params.get("t");
  const composing = params.get("new") === "1";
  const open = (id: string | null, extra = "") => router.replace(`/app/messages${id ? `?t=${id}` : extra}`);
  useEffect(() => {
    if (!sel && !composing && list.data?.length) open(list.data[0].id);
  }, [list.data, sel, composing]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="msg-shell">
      <aside className="msg-list" aria-label="Conversations">
        <div className="msg-list-head">
          <h1>Messages</h1>
          <button className="btn sm primary" onClick={() => open(null, "?new=1")}><PenSquare size={15} /> New</button>
        </div>
        <div className="panel-filter" style={{ margin: "0 12px 8px" }}>
          <Search size={14} className="icon" />
          <input aria-label="Search conversations" placeholder="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="msg-items">
          {list.data?.length === 0 && <div className="small muted" style={{ padding: 16 }}>No conversations yet.</div>}
          {list.data?.map((t) => (
            <button key={t.id} className={`msg-item ${sel === t.id ? "on" : ""}`} onClick={() => open(t.id)} aria-current={sel === t.id ? "true" : undefined}>
              <span className="avatar sm">{initials(t.last_sender || t.created_by)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="row-flex" style={{ gap: 6 }}>
                  <span className="ellipsis" style={{ fontWeight: 600, flex: 1 }}>{t.subject}</span>
                  <span className="small muted" style={{ flex: "none" }}>{ago(t.last_at)}</span>
                </span>
                <span className="small muted ellipsis" style={{ display: "block" }}>{t.last_body}</span>
              </span>
            </button>
          ))}
        </div>
      </aside>
      <section className="msg-thread">
        {composing ? (
          <Compose initialSubject={params.get("subject") ?? ""} refDoctype={params.get("ref_doctype")} refName={params.get("ref_name")}
            onSent={(id) => { list.reload(); toast("Message sent"); open(id); }} />
        ) : sel ? (
          <Thread id={sel} me={me.data?.user.email ?? ""} onReply={() => list.reload()} />
        ) : (
          <Empty icon={<MessageSquare size={28} />} title="No conversation selected" text="Start a conversation with your team, a buyer, a lender or support." action={<button className="btn primary" onClick={() => open(null, "?new=1")}>New message</button>} />
        )}
      </section>
    </div>
  );
}

function Thread({ id, me, onReply }: { id: string; me: string; onReply: () => void }) {
  const t = useApi<{ thread: Thread; messages: Msg[] }>(`/api/messages/${id}`);
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [t.data]);
  const send = async () => {
    if (!body.trim()) return;
    setErr(null);
    try {
      await api(`/api/messages/${id}`, { method: "POST", json: { body } });
      setBody("");
      t.reload();
      onReply();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  if (!t.data) return <div style={{ padding: 24 }}><ErrorBox error={t.error} /></div>;
  const th = t.data.thread;
  return (
    <>
      <header className="msg-thread-head">
        <div style={{ minWidth: 0 }}>
          <h2 className="ellipsis">{th.subject}</h2>
          <div className="small muted">Started by {th.created_by} · {ago(th.created_at)}</div>
        </div>
        {th.ref_doctype && th.ref_name && <Link className="btn sm" href={docHref(th.ref_doctype, th.ref_name)}>{th.ref_doctype} {th.ref_name} <ArrowUpRight size={14} /></Link>}
      </header>
      <div className="msg-body">
        {t.data.messages.map((m) => (
          <div key={m.id} className={`msg-bubble ${m.sender === me ? "mine" : ""}`}>
            <div className="small muted">{m.sender === me ? "You" : m.sender} · {ago(m.created_at)}</div>
            <div className="msg-text">{m.body}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <footer className="msg-compose">
        <ErrorBox error={err} />
        <textarea className="input textarea" rows={3} aria-label="Reply" placeholder="Write a reply…" value={body} onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
        <div className="row-flex" style={{ justifyContent: "space-between" }}>
          <span className="small muted">Ctrl + Enter to send</span>
          <button className="btn primary" onClick={send} disabled={!body.trim()}><Send size={15} /> Send</button>
        </div>
      </footer>
    </>
  );
}

function Compose({ initialSubject, refDoctype, refName, onSent }: { initialSubject: string; refDoctype: string | null; refName: string | null; onSent: (id: string) => void }) {
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ id: string }>("/api/messages", { method: "POST", json: { subject, body, ref_doctype: refDoctype, ref_name: refName } });
      onSent(r.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ padding: 24, maxWidth: 720 }}>
      <h2 style={{ marginTop: 0 }}>New message</h2>
      <ErrorBox error={err} />
      <div className="field mb16">
        <label htmlFor="m-subj">Subject</label>
        <input id="m-subj" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      {refDoctype && refName && <div className="small muted mb16">About {refDoctype} {refName}</div>}
      <div className="field mb16">
        <label htmlFor="m-body">Message</label>
        <textarea id="m-body" className="input textarea" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <button className="btn primary" onClick={send} disabled={busy}><Send size={15} /> Send</button>
    </div>
  );
}
