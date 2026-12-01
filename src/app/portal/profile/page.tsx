// app/portal/profile/page.tsx — My Account: the workspace + alert prefs.
// Alert prefs are the only per-tenant profile settings in this build.
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Resp = { workspace: { id: string; slug: string; name: string; created_at: string } | null; alerts: Record<string, unknown> };

export default function ProfilePage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dealAlerts, setDealAlerts] = useState(true);
  const [priceAlerts, setPriceAlerts] = useState(true);
  const [weeklyDigest, setWeeklyDigest] = useState(false);

  useEffect(() => {
    api<Resp>("/api/portal/profile").then((r) => {
      setData(r);
      if (typeof r.alerts.deal_alerts === "boolean") setDealAlerts(r.alerts.deal_alerts);
      if (typeof r.alerts.price_alerts === "boolean") setPriceAlerts(r.alerts.price_alerts);
      if (typeof r.alerts.weekly_digest === "boolean") setWeeklyDigest(r.alerts.weekly_digest);
    }).catch((e) => setError(e.message));
  }, []);

  const save = async () => {
    setError(""); setNotice("");
    try {
      await api("/api/portal/profile", { method: "POST", body: JSON.stringify({ alerts: { deal_alerts: dealAlerts, price_alerts: priceAlerts, weekly_digest: weeklyDigest } }) });
      setNotice("Alert preferences saved.");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div>
      <h1>My Account</h1>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert ok">{notice}</div>}
      {data?.workspace && (
        <div className="card">
          <h2>Workspace</h2>
          <p><strong>{data.workspace.name}</strong> <span className="muted">({data.workspace.slug})</span></p>
          <p className="muted small">Tenant {data.workspace.id} · created {String(data.workspace.created_at).slice(0, 10)}</p>
        </div>
      )}
      <div className="card">
        <h2>DealAlert settings</h2>
        <div className="field"><label><input type="checkbox" checked={dealAlerts} onChange={(e) => setDealAlerts(e.target.checked)} /> Deal alerts</label></div>
        <div className="field"><label><input type="checkbox" checked={priceAlerts} onChange={(e) => setPriceAlerts(e.target.checked)} /> Price alerts</label></div>
        <div className="field"><label><input type="checkbox" checked={weeklyDigest} onChange={(e) => setWeeklyDigest(e.target.checked)} /> Weekly digest</label></div>
        <button className="btn primary" onClick={save}>Save preferences</button>
      </div>
    </div>
  );
}
