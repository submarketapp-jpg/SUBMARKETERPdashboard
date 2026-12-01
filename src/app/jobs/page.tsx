// app/jobs/page.tsx — the closing-review queue: enqueue, run, acknowledge.
// No production scheduler in this build — jobs run on demand from here.
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Job = { id: string; kind: string; status: string; payload: Record<string, unknown>; result: Record<string, unknown> | null; created_at: string; updated_at: string };

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [opp, setOpp] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const r = await api<{ jobs: Job[] }>("/api/jobs");
      setJobs(r.jobs);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  useEffect(() => { load(); }, []);

  const enqueue = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await api<{ job: Job }>("/api/jobs", { method: "POST", body: JSON.stringify({ kind: "closing_review", payload: { opportunity: opp } }) });
      setNotice(`Job ${r.job.id} queued.`);
      setOpp("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const runJob = async (id: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await api<{ result: { checks: { name: string; pass: boolean; detail: string }[]; passed: number; total: number; ready: boolean } }>("/api/jobs/run", { method: "POST", body: JSON.stringify({ job_id: id }) });
      setNotice(`Closing review: ${r.result.passed}/${r.result.total} checks passed — ${r.result.ready ? "READY" : "NOT READY"}.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const ack = async (id: string) => {
    setBusy(true); setError("");
    try { await api("/api/jobs/acknowledge", { method: "POST", body: JSON.stringify({ job_id: id }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <h1>Jobs</h1>
      <p className="muted">Closing-review queue. There is no production scheduler in this build — jobs run on demand from this page.</p>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      <div className="toolbar">
        <input placeholder="Opportunity name…" value={opp} onChange={(e) => setOpp(e.target.value)} aria-label="Opportunity name" style={{ minWidth: 280 }} />
        <button className="btn primary" onClick={enqueue} disabled={!opp.trim() || busy}>Enqueue closing review</button>
      </div>
      {jobs.length === 0 ? <p className="muted">No jobs yet.</p> : (
        <table>
          <thead><tr><th>Job</th><th>Kind</th><th>Status</th><th>Opportunity</th><th>Result</th><th></th></tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="mono small">{j.id.slice(0, 8)}</td>
                <td>{j.kind}</td>
                <td><span className={`badge ${j.status === "done" ? "submitted" : j.status === "failed" ? "cancelled" : "draft"}`}>{j.status}</span></td>
                <td>{String(j.payload.opportunity ?? "")}</td>
                <td className="small">
                  {j.result ? `${(j.result as { passed?: number; total?: number }).passed}/${(j.result as { total?: number }).total} checks passed` : "—"}
                  {j.result && Array.isArray((j.result as { checks?: unknown }).checks) && (
                    <ul>{((j.result as { checks: { name: string; pass: boolean; detail: string }[] }).checks).map((c) => <li key={c.name}>{c.pass ? "✓" : "✗"} {c.name} — {c.detail}</li>)}</ul>
                  )}
                </td>
                <td>
                  {j.status === "queued" && <button className="btn" onClick={() => runJob(j.id)} disabled={busy}>Run</button>}{" "}
                  {(j.status === "done" || j.status === "failed") && <button className="btn" onClick={() => ack(j.id)} disabled={busy}>Acknowledge</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
