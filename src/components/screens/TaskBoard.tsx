"use client";
// Task board — Frappe Projects' Task kanban (Desk: /app/task/view/kanban)
// presented like the user's task_projects reference: project rail on the
// left, Board / List / Calendar views, drag a card between columns to change
// Task.status, quick-add per column, priority and due-date filters.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, LayoutGrid, List, CalendarDays, Calendar, Flag, Search, FolderKanban, ChevronLeft, ChevronRight } from "lucide-react";
import { api, useApi, fmtDate, Loading, ErrorBox, Empty, Pill, useToast, invalidate, today } from "@/components/ui";
import { optLabel } from "@/components/desk/controls";

type Task = {
  name: string; subject: string; status: string; priority?: string; project?: string; task_type?: string; type?: string;
  exp_end_date?: string; exp_start_date?: string; description?: string; progress?: number; trade?: string; cost_cents?: number; color?: string;
};
type Project = { name: string; project_name?: string; status?: string; percent_complete?: number };

const COLS: { key: string; label: string }[] = [
  { key: "Open", label: "To do" },
  { key: "Working", label: "In progress" },
  { key: "Pending Review", label: "In review" },
  { key: "Completed", label: "Done" },
];
const DOTS = ["#7a1f2b", "#0e6170", "#1f5b3a", "#0077c5", "#8e44ad", "#d4731a"];
const enc = encodeURIComponent;
const strip = (h?: string) => (h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const day = (d?: string) => (d ? String(d).slice(0, 10) : "");

export default function TaskBoard() {
  const sp = useSearchParams();
  const router = useRouter();
  const view = sp.get("view") ?? "board";
  const project = sp.get("project") ?? "";
  const priority = sp.get("priority") ?? "";
  const due = sp.get("due") ?? "";
  const [q, setQ] = useState("");
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    router.replace(`/app/task-board?${n.toString()}`);
  };
  const tasksUrl = `/api/doc/Task?limit=500&sort=modified&dir=desc${project ? `&project=${enc(project)}` : ""}${priority ? `&priority=${enc(priority)}` : ""}`;
  const { data, error, loading, setData } = useApi<{ rows: Task[] }>(tasksUrl);
  const { data: projs } = useApi<{ rows: Project[] }>("/api/doc/Project?limit=100&sort=modified&dir=desc");
  const toast = useToast();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const t0 = today();
  const weekEnd = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const rows = useMemo(() => (data?.rows ?? []).filter((t) => {
    if (q && !`${t.subject} ${strip(t.description)}`.toLowerCase().includes(q.toLowerCase())) return false;
    const d = day(t.exp_end_date);
    if (due === "overdue" && !(d && d < t0 && t.status !== "Completed")) return false;
    if (due === "week" && !(d && d >= t0 && d <= weekEnd)) return false;
    if (due === "none" && d) return false;
    return true;
  }), [data, q, due, t0, weekEnd]);

  const move = async (name: string, status: string) => {
    const prev = data;
    setData((d) => d && { ...d, rows: d.rows.map((t) => (t.name === name ? { ...t, status, progress: status === "Completed" ? 100 : t.progress } : t)) });
    try {
      await api(`/api/doc/Task/${enc(name)}`, { method: "PATCH", json: { status, ...(status === "Completed" ? { progress: 100, completed_on: t0 } : {}) } });
      invalidate("/api/doc/Task");
    } catch (e) { setData(() => prev); toast((e as Error).message, "error"); }
  };
  const quickAdd = async (status: string) => {
    const subject = draft.trim();
    if (!subject) { setAdding(null); return; }
    try {
      const r = await api<{ doc: Task }>("/api/doc/Task", { method: "POST", json: { subject, status, project: project || undefined, priority: "Medium" } });
      setData((d) => ({ rows: [r.doc, ...(d?.rows ?? [])] }));
      setDraft("");
      invalidate("/api/doc/Task");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const projName = (n?: string) => projs?.rows.find((p) => p.name === n)?.project_name ?? n ?? "";
  const title = project ? projName(project) : "All tasks";
  const newHref = `/app/task/new${project ? `?project=${enc(project)}` : ""}`;

  return (
    <div className="tb">
      <aside className="tb-rail" aria-label="Task views and projects">
        <div className="tb-label">Views</div>
        {[["board", "Board", LayoutGrid], ["list", "List", List], ["calendar", "Calendar", CalendarDays]].map(([k, l, I]) => {
          const Icon = I as typeof List;
          return <button key={k as string} className={`tb-item ${view === k ? "on" : ""}`} onClick={() => set("view", k === "board" ? "" : (k as string))}><Icon size={16} /> {l as string}</button>;
        })}
        <div className="tb-label row-flex" style={{ justifyContent: "space-between", marginTop: 18 }}>
          Projects <Link href="/app/project/new" aria-label="New project" className="tb-add"><Plus size={14} /></Link>
        </div>
        <button className={`tb-item ${!project ? "on" : ""}`} onClick={() => set("project", "")}><FolderKanban size={15} /> All tasks</button>
        {(projs?.rows ?? []).map((p, i) => (
          <button key={p.name} className={`tb-item ${project === p.name ? "on" : ""}`} onClick={() => set("project", p.name)}>
            <i className="tb-dot" style={{ background: DOTS[i % DOTS.length] }} /> <span className="ellipsis">{p.project_name ?? p.name}</span>
          </button>
        ))}
        {projs && projs.rows.length === 0 && <p className="small muted" style={{ padding: "4px 10px" }}>No projects yet. Group rehab and closing tasks by property with a project.</p>}
      </aside>

      <div className="tb-main">
        <div className="tb-head">
          <div>
            <h1>{title}</h1>
            <div className="row-flex" style={{ marginTop: 12, flexWrap: "wrap" }}>
              <label className="tb-filter"><Flag size={14} />
                <select value={priority} onChange={(e) => set("priority", e.target.value)} aria-label="Priority">
                  <option value="">Priority</option>{["Low", "Medium", "High", "Urgent"].map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
              <label className="tb-filter"><Calendar size={14} />
                <select value={due} onChange={(e) => set("due", e.target.value)} aria-label="Due date">
                  <option value="">Due date</option><option value="overdue">Overdue</option><option value="week">Due this week</option><option value="none">No due date</option>
                </select>
              </label>
              {project && <Link className="small" href={`/app/project/${enc(project)}`}>Project details</Link>}
            </div>
          </div>
          <div className="row-flex">
            <label className="tb-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" /></label>
            <Link className="btn primary" href={newHref}><Plus size={15} /> Add task</Link>
          </div>
        </div>
        {error && <div style={{ padding: 20 }}><ErrorBox error={error} /></div>}
        {loading && !data && <div style={{ padding: 24 }}><Loading rows={5} /></div>}
        {data && data.rows.length === 0 && !priority && (
          <Empty icon={<FolderKanban size={28} />} title="No tasks yet" text="Track rehab scopes, closing checklists and follow-ups. Drag cards across columns as work moves." action={<Link className="btn primary" href={newHref}>Add your first task</Link>} />
        )}
        {data && (data.rows.length > 0 || priority) && view === "board" && (
          <div className="kanban tb-board">
            {COLS.map((c) => {
              const list = rows.filter((t) => (c.key === "Open" ? !["Working", "Pending Review", "Completed", "Cancelled", "Template"].includes(t.status) : t.status === c.key));
              return (
                <section key={c.key} className={`kan-col tb-col ${over === c.key ? "over" : ""}`} aria-label={c.label}
                  onDragOver={(e) => { e.preventDefault(); setOver(c.key); }} onDragLeave={() => setOver(null)}
                  onDrop={(e) => { e.preventDefault(); setOver(null); const n = e.dataTransfer.getData("text/plain"); const t = data.rows.find((x) => x.name === n); if (t && t.status !== c.key) move(n, c.key); }}>
                  <h4><span>{c.label} <span className="tb-count">{list.length}</span></span>
                    <button className="tb-add" aria-label={`Add task to ${c.label}`} onClick={() => { setAdding(c.key); setDraft(""); }}><Plus size={14} /></button></h4>
                  {adding === c.key && (
                    <form className="kan-card" onSubmit={(e) => { e.preventDefault(); quickAdd(c.key); }}>
                      <input autoFocus className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Task title, then Enter" onBlur={() => quickAdd(c.key)} onKeyDown={(e) => e.key === "Escape" && setAdding(null)} />
                    </form>
                  )}
                  {list.map((t) => <Card key={t.name} t={t} dragging={dragging === t.name} onDrag={setDragging} project={project ? "" : projName(t.project)} today={t0} />)}
                </section>
              );
            })}
          </div>
        )}
        {data && data.rows.length > 0 && view === "list" && (
          <div style={{ padding: "0 24px 24px" }}>
            <div className="card table-wrap">
              <table className="tbl">
                <thead><tr><th>Task</th><th>Project</th><th>Type</th><th>Priority</th><th>Due</th><th>Progress</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.name}>
                      <td><Link href={`/app/task/${enc(t.name)}`}>{t.subject}</Link></td>
                      <td>{projName(t.project)}</td>
                      <td>{optLabel(t.task_type ?? t.type ?? "")}</td>
                      <td>{t.priority}</td>
                      <td className={day(t.exp_end_date) && day(t.exp_end_date) < t0 && t.status !== "Completed" ? "neg" : ""}>{fmtDate(t.exp_end_date)}</td>
                      <td><div className="tb-prog"><i style={{ width: `${Number(t.progress ?? 0)}%` }} /></div></td>
                      <td>
                        <select className="input sm" value={t.status} onChange={(e) => move(t.name, e.target.value)} aria-label={`Status of ${t.subject}`}>
                          {["Open", "Working", "Pending Review", "Overdue", "Completed", "Cancelled"].map((s) => <option key={s}>{s}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {data && data.rows.length > 0 && view === "calendar" && <MonthCal tasks={rows} />}
      </div>
    </div>
  );
}

function Card({ t, dragging, onDrag, project, today: t0 }: { t: Task; dragging: boolean; onDrag: (n: string | null) => void; project: string; today: string }) {
  const tag = t.task_type ?? t.trade ?? t.type;
  const d = day(t.exp_end_date);
  const late = d && d < t0 && t.status !== "Completed";
  return (
    <Link href={`/app/task/${enc(t.name)}`} className={`kan-card tb-card ${dragging ? "drag" : ""}`} draggable
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.name); onDrag(t.name); }} onDragEnd={() => onDrag(null)}>
      <div className="tb-tags">
        {tag && <span className="tb-tag">{optLabel(tag)}</span>}
        {(t.priority === "Urgent" || t.priority === "High") && <span className={`tb-tag ${t.priority === "Urgent" ? "red" : "amber"}`}>{t.priority}</span>}
      </div>
      <div className="tb-title">{t.subject}</div>
      {strip(t.description) && <div className="tb-desc">{strip(t.description)}</div>}
      {Number(t.progress) > 0 && Number(t.progress) < 100 && <div className="tb-prog" style={{ marginTop: 8 }}><i style={{ width: `${t.progress}%` }} /></div>}
      <div className="tb-foot">
        {d ? <span className={late ? "neg" : ""}><Calendar size={13} /> {fmtDate(d)}</span> : <span />}
        {project && <span className="ellipsis small muted">{project}</span>}
      </div>
    </Link>
  );
}

function MonthCal({ tasks }: { tasks: Task[] }) {
  const [off, setOff] = useState(0);
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + off);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => { const x = new Date(start); x.setDate(start.getDate() + i); return x; });
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return (
    <div style={{ padding: "0 24px 24px" }}>
      <div className="row-flex" style={{ marginBottom: 10 }}>
        <button className="btn sm" onClick={() => setOff(off - 1)} aria-label="Previous month"><ChevronLeft size={14} /></button>
        <strong style={{ minWidth: 140, textAlign: "center" }}>{first.toLocaleString("en-US", { month: "long", year: "numeric" })}</strong>
        <button className="btn sm" onClick={() => setOff(off + 1)} aria-label="Next month"><ChevronRight size={14} /></button>
        <button className="btn sm ghost" onClick={() => setOff(0)}>Today</button>
      </div>
      <div className="tb-cal card">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <div key={w} className="tb-cal-h">{w}</div>)}
        {cells.map((c) => {
          const k = iso(c);
          const list = tasks.filter((t) => day(t.exp_end_date) === k);
          return (
            <div key={k} className={`tb-cal-d ${c.getMonth() !== first.getMonth() ? "out" : ""} ${k === iso(new Date()) ? "now" : ""}`}>
              <div className="small">{c.getDate()}</div>
              {list.slice(0, 3).map((t) => <Link key={t.name} href={`/app/task/${enc(t.name)}`} className="tb-cal-t"><Pill s={t.status}>{t.subject}</Pill></Link>)}
              {list.length > 3 && <div className="small muted">+{list.length - 3} more</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
