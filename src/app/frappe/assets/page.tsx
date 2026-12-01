// app/frappe/assets/page.tsx — the asset inventory this app serves.
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Resp = { assets: { file: string; bytes: number | null; present: boolean }[] };

export default function AssetsPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Resp>("/api/frappe/assets").then(setData).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div>
      <h1>Assets</h1>
      <table>
        <thead><tr><th>File</th><th>Size</th><th>Present</th></tr></thead>
        <tbody>
          {data.assets.map((a) => (
            <tr key={a.file}>
              <td className="mono">{a.file}</td>
              <td>{a.bytes === null ? "—" : `${(a.bytes / 1024).toFixed(1)} KB`}</td>
              <td>{a.present ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
