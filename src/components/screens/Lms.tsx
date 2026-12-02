"use client";
// Learning & Onboarding — Frappe LMS (LMS Course, Course Chapter, Course
// Lesson, LMS Enrollment, LMS Certificate) as the user's lms_view reference:
// KPI strip, Courses / Learners / Certifications tabs, course cards, and a
// course player (chapters → lessons, enroll, mark complete → progress).
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GraduationCap, Plus, BookOpen, Users, Award, ChevronLeft, CheckCircle2, Circle, PlayCircle, Pencil } from "lucide-react";
import { api, useApi, fmtDate, Loading, ErrorBox, Empty, Pill, useToast, invalidate, initials, today } from "@/components/ui";

type Course = { name: string; title: string; short_introduction?: string; published?: number | boolean; status?: string; card_gradient?: string; lessons?: number; enrollments?: number; category?: string; enable_certification?: number | boolean; image?: string };
type Enroll = { name: string; member: string; member_name?: string; course: string; progress?: number; current_lesson?: string; creation?: string; certificate?: string };
type Cert = { name: string; member: string; member_name?: string; course: string; course_title?: string; issue_date?: string; expiry_date?: string };
type Chapter = { name: string; title: string; course: string; creation?: string };
type Lesson = { name: string; title: string; chapter?: string; course: string; body?: string; content?: string; youtube?: string; creation?: string };
type Me = { user: { email: string; name: string } };

const GRAD: Record<string, string> = { Red: "#fde2e1", Blue: "#dceefb", Green: "#dff3e3", Amber: "#fff1d6", Cyan: "#d9f3f7", Orange: "#ffe6d5", Pink: "#fde1ee", Purple: "#ece3fb", Teal: "#d7f2ec", Violet: "#e8e1fc", Yellow: "#fff8cf", Gray: "#f1efeb" };
const enc = encodeURIComponent;
const on = (v: unknown) => v === true || Number(v) === 1;

export default function Lms() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = sp.get("tab") ?? "courses";
  const course = sp.get("course");
  const { data: cs, error, loading } = useApi<{ rows: Course[] }>("/api/doc/LMS%20Course?limit=200&sort=modified&dir=desc");
  const { data: en } = useApi<{ rows: Enroll[] }>("/api/doc/LMS%20Enrollment?limit=1000");
  const { data: ce } = useApi<{ rows: Cert[] }>("/api/doc/LMS%20Certificate?limit=500&sort=issue_date&dir=desc");
  const { data: ls } = useApi<{ rows: Lesson[] }>("/api/doc/Course%20Lesson?limit=2000");
  const courses = cs?.rows ?? [];
  const enrolls = en?.rows ?? [];
  const certs = ce?.rows ?? [];
  const lessonCount = (c: string) => (ls?.rows ?? []).filter((l) => l.course === c).length;
  const stats = useMemo(() => {
    const pub = courses.filter((c) => on(c.published)).length;
    const learners = new Set(enrolls.map((e) => e.member)).size;
    const rate = enrolls.length ? Math.round(enrolls.reduce((s, e) => s + Number(e.progress ?? 0), 0) / enrolls.length) : 0;
    const expiring = certs.filter((c) => c.expiry_date && String(c.expiry_date).slice(0, 10) < today()).length;
    return { pub, learners, rate, expiring };
  }, [courses, enrolls, certs]);
  const go = (q: string) => router.push(`/app/lms${q}`);

  if (course) return <CoursePlayer name={course} onBack={() => go("")} />;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Learning & onboarding</h1>
          <div className="sub">Courses, lesson progress and team certification for acquisitions, underwriting and property operations.</div>
        </div>
        <div className="row-flex">
          <Link className="btn" href="/app/lms-category">Categories</Link>
          <Link className="btn primary" href="/app/lms-course/new"><Plus size={15} /> New course</Link>
        </div>
      </div>
      <div className="kpi-row" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        <div className="kpi card"><div className="small muted">Published courses</div><div className="kpi-v" style={{ color: "var(--green)" }}>{stats.pub}</div><div className="small muted">Live for learners</div></div>
        <div className="kpi card"><div className="small muted">Active learners</div><div className="kpi-v">{stats.learners}</div><div className="small muted">{enrolls.length} enrollments</div></div>
        <div className="kpi card"><div className="small muted">Completion rate</div><div className="kpi-v" style={{ color: "var(--green)" }}>{stats.rate}%</div><div className="small muted">Average progress</div></div>
        <div className="kpi card"><div className="small muted">Expired certificates</div><div className="kpi-v" style={{ color: stats.expiring ? "#8a5a00" : undefined }}>{stats.expiring}</div><div className="small muted">Need renewal</div></div>
      </div>
      <div className="seg" role="tablist" style={{ margin: "18px 0 14px" }}>
        {[["courses", "Courses", courses.length], ["learners", "Learners", enrolls.length], ["certs", "Certifications", certs.length]].map(([k, l, n]) => (
          <button key={k as string} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => go(k === "courses" ? "" : `?tab=${k}`)}>{l as string} <span className="tb-count">{n as number}</span></button>
        ))}
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !cs && <Loading rows={5} />}
      {cs && tab === "courses" && (courses.length === 0 ? (
        <Empty icon={<GraduationCap size={28} />} title="No courses yet" text="Build onboarding for acquisitions reps, underwriters and property managers — chapters, lessons and certificates." action={<Link className="btn primary" href="/app/lms-course/new">Create a course</Link>} />
      ) : (
        <div className="lms-grid">
          {courses.map((c) => {
            const ce2 = enrolls.filter((e) => e.course === c.name);
            const avg = ce2.length ? ce2.reduce((s, e) => s + Number(e.progress ?? 0), 0) / ce2.length : 0;
            return (
              <button key={c.name} className="lms-card card" onClick={() => go(`?course=${enc(c.name)}`)}>
                <div className="lms-cover" style={{ background: c.image ? `center/cover url(${c.image})` : `linear-gradient(180deg, ${GRAD[c.card_gradient ?? "Gray"] ?? GRAD.Gray}, #dedcd8)` }}>
                  <span className={`lms-badge ${on(c.published) ? "pub" : "draft"}`}>{on(c.published) ? "Published" : "Draft"}</span>
                  {!c.image && <GraduationCap size={40} strokeWidth={1.4} />}
                </div>
                <div className="lms-body">
                  <div className="tb-title" style={{ fontSize: 15.5 }}>{c.title}</div>
                  <div className="tb-desc">{c.short_introduction ?? ""}</div>
                  <div className="tb-prog" style={{ marginTop: 12 }}><i style={{ width: `${avg}%`, background: "var(--green)" }} /></div>
                  <div className="tb-foot">
                    <span><BookOpen size={13} /> {lessonCount(c.name) || Number(c.lessons ?? 0)} lessons</span>
                    {c.category && <span>{c.category}</span>}
                    <span><Users size={13} /> {ce2.length}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ))}
      {cs && tab === "learners" && (
        <div className="card table-wrap">
          {enrolls.length === 0 ? <Empty icon={<Users size={26} />} title="No enrollments" text="Learners appear when they enroll in a course." /> : (
            <table className="tbl">
              <thead><tr><th>Learner</th><th>Course</th><th>Progress</th><th>Enrolled</th><th>Certificate</th></tr></thead>
              <tbody>{enrolls.map((e) => (
                <tr key={e.name}>
                  <td><span className="row-flex"><span className="avatar sm">{initials(e.member_name ?? e.member)}</span>{e.member_name ?? e.member}</span></td>
                  <td><button className="link" onClick={() => go(`?course=${enc(e.course)}`)}>{courses.find((c) => c.name === e.course)?.title ?? e.course}</button></td>
                  <td style={{ minWidth: 160 }}><div className="row-flex"><div className="tb-prog" style={{ flex: 1 }}><i style={{ width: `${Number(e.progress ?? 0)}%`, background: "var(--green)" }} /></div><span className="small num">{Math.round(Number(e.progress ?? 0))}%</span></div></td>
                  <td>{fmtDate(e.creation)}</td>
                  <td>{e.certificate ? <Link href={`/app/lms-certificate/${enc(e.certificate)}`}>{e.certificate}</Link> : <span className="muted">—</span>}</td>
                </tr>))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {cs && tab === "certs" && (
        <div className="card table-wrap">
          {certs.length === 0 ? <Empty icon={<Award size={26} />} title="No certificates issued" text="Certificates are issued when a learner completes a course with certification enabled." /> : (
            <table className="tbl">
              <thead><tr><th>Certificate</th><th>Learner</th><th>Course</th><th>Issued</th><th>Expires</th></tr></thead>
              <tbody>{certs.map((c) => {
                const exp = c.expiry_date && String(c.expiry_date).slice(0, 10) < today();
                return (
                  <tr key={c.name}>
                    <td><Link href={`/app/lms-certificate/${enc(c.name)}`}>{c.name}</Link></td>
                    <td>{c.member_name ?? c.member}</td>
                    <td>{c.course_title ?? courses.find((x) => x.name === c.course)?.title ?? c.course}</td>
                    <td>{fmtDate(c.issue_date)}</td>
                    <td>{c.expiry_date ? <Pill s={exp ? "Overdue" : "Active"}>{fmtDate(c.expiry_date)}</Pill> : <span className="muted">Never</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function CoursePlayer({ name, onBack }: { name: string; onBack: () => void }) {
  const { data: cd, error } = useApi<{ doc: Course & { description?: string } }>(`/api/doc/LMS%20Course/${enc(name)}`);
  const { data: ch } = useApi<{ rows: Chapter[] }>(`/api/doc/Course%20Chapter?course=${enc(name)}&limit=200&sort=creation&dir=asc`);
  const { data: ls } = useApi<{ rows: Lesson[] }>(`/api/doc/Course%20Lesson?course=${enc(name)}&limit=1000&sort=creation&dir=asc`);
  const { data: me } = useApi<Me>("/api/me");
  const enUrl = me ? `/api/doc/LMS%20Enrollment?course=${enc(name)}&member=${enc(me.user.email)}&limit=1` : null;
  const { data: en, reload } = useApi<{ rows: Enroll[] }>(enUrl);
  const toast = useToast();
  const [sel, setSel] = useState<string | null>(null);
  const chapters = ch?.rows ?? [];
  const lessons = ls?.rows ?? [];
  const ordered = [...chapters.flatMap((c) => lessons.filter((l) => l.chapter === c.name)), ...lessons.filter((l) => !chapters.some((c) => c.name === l.chapter))];
  const mine = en?.rows[0];
  const done = mine ? Math.round((Number(mine.progress ?? 0) / 100) * ordered.length) : 0;
  const cur = ordered.find((l) => l.name === sel) ?? ordered.find((l) => l.name === mine?.current_lesson) ?? ordered[0];
  const curIdx = cur ? ordered.indexOf(cur) : -1;
  const enroll = async () => {
    if (!me) return;
    try {
      await api("/api/doc/LMS%20Enrollment", { method: "POST", json: { course: name, member: me.user.email, member_name: me.user.name, member_type: "Student", role: "Member", progress: 0, current_lesson: ordered[0]?.name } });
      invalidate("/api/doc/LMS%20Enrollment"); reload(); toast("Enrolled");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const complete = async () => {
    if (!mine || !cur) return;
    const n = Math.max(done, curIdx + 1);
    const progress = ordered.length ? Math.min(100, (n / ordered.length) * 100) : 100;
    const next = ordered[curIdx + 1];
    try {
      await api(`/api/doc/LMS%20Enrollment/${enc(mine.name)}`, { method: "PATCH", json: { progress, current_lesson: next?.name ?? cur.name } });
      invalidate("/api/doc/LMS%20Enrollment"); reload();
      if (next) setSel(next.name); else toast("Course complete");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const c = cd?.doc;
  const yt = cur?.youtube ? (cur.youtube.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{6,})/)?.[1] ?? cur.youtube) : null;
  return (
    <div className="page">
      <button className="link row-flex" onClick={onBack} style={{ marginBottom: 10 }}><ChevronLeft size={15} /> All courses</button>
      {error && <ErrorBox error={error} />}
      {!c && !error && <Loading rows={5} />}
      {c && (
        <>
          <div className="page-head">
            <div>
              <h1>{c.title} <Pill s={on(c.published) ? "Active" : "Draft"}>{on(c.published) ? "Published" : "Draft"}</Pill></h1>
              <div className="sub">{c.short_introduction}</div>
            </div>
            <div className="row-flex">
              <Link className="btn" href={`/app/lms-course/${enc(name)}`}><Pencil size={14} /> Edit course</Link>
              <Link className="btn" href={`/app/course-chapter/new?course=${enc(name)}`}><Plus size={14} /> Chapter</Link>
              <Link className="btn" href={`/app/course-lesson/new?course=${enc(name)}${chapters[0] ? `&chapter=${enc(chapters[chapters.length - 1].name)}` : ""}`}><Plus size={14} /> Lesson</Link>
              {!mine && <button className="btn primary" onClick={enroll} disabled={!me}>Enroll</button>}
            </div>
          </div>
          <div className="lms-player">
            <aside className="card lms-outline" aria-label="Course outline">
              {mine && <div className="card-pad" style={{ borderBottom: "1px solid var(--line-soft)" }}>
                <div className="small muted">Your progress</div>
                <div className="row-flex"><div className="tb-prog" style={{ flex: 1 }}><i style={{ width: `${Number(mine.progress ?? 0)}%`, background: "var(--green)" }} /></div><strong className="small">{Math.round(Number(mine.progress ?? 0))}%</strong></div>
              </div>}
              {ordered.length === 0 && <p className="card-pad small muted">No lessons yet. Add a chapter, then lessons to it.</p>}
              {chapters.map((chp) => (
                <div key={chp.name}>
                  <div className="lms-ch">{chp.title}</div>
                  {lessons.filter((l) => l.chapter === chp.name).map((l) => {
                    const i = ordered.indexOf(l);
                    return (
                      <button key={l.name} className={`lms-ls ${cur?.name === l.name ? "on" : ""}`} onClick={() => setSel(l.name)}>
                        {i < done ? <CheckCircle2 size={15} color="var(--green)" /> : cur?.name === l.name ? <PlayCircle size={15} /> : <Circle size={15} />}
                        <span>{l.title}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </aside>
            <article className="card card-pad lms-lesson">
              {!cur ? <div className="prose" dangerouslySetInnerHTML={{ __html: c.description ?? "<p class='muted'>No description.</p>" }} /> : (
                <>
                  <div className="small muted">Lesson {curIdx + 1} of {ordered.length}</div>
                  <h2 style={{ margin: "4px 0 14px" }}>{cur.title}</h2>
                  {yt && <div className="lms-video"><iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={cur.title} allowFullScreen /></div>}
                  <div className="prose" dangerouslySetInnerHTML={{ __html: md(cur.body ?? cur.content ?? "") }} />
                  <div className="row-flex" style={{ marginTop: 24, justifyContent: "space-between" }}>
                    <button className="btn" disabled={curIdx <= 0} onClick={() => setSel(ordered[curIdx - 1].name)}>Previous</button>
                    <div className="row-flex">
                      <Link className="btn ghost" href={`/app/course-lesson/${enc(cur.name)}`}><Pencil size={14} /> Edit lesson</Link>
                      {mine ? <button className="btn primary" onClick={complete}>{curIdx < done ? (ordered[curIdx + 1] ? "Next lesson" : "Completed") : "Mark complete"}</button>
                        : <button className="btn primary" onClick={enroll}>Enroll to track progress</button>}
                    </div>
                  </div>
                </>
              )}
            </article>
          </div>
        </>
      )}
    </div>
  );
}

// Minimal, escaped Markdown → HTML for lesson bodies (headings, lists,
// bold/italic, links, paragraphs). HTML bodies pass through unchanged.
function md(src: string): string {
  if (/^\s*</.test(src)) return src;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/`(.+?)`/g, "<code>$1</code>").replace(/\[(.+?)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const out: string[] = [];
  let list: string[] | null = null;
  const flush = () => { if (list) { out.push(`<ul>${list.join("")}</ul>`); list = null; } };
  for (const line of src.split(/\r?\n/)) {
    const h = line.match(/^(#{1,4})\s+(.*)/);
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (h) { flush(); out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`); }
    else if (li) { (list ??= []).push(`<li>${inline(li[1])}</li>`); }
    else if (!line.trim()) flush();
    else { flush(); out.push(`<p>${inline(line)}</p>`); }
  }
  flush();
  return out.join("");
}
