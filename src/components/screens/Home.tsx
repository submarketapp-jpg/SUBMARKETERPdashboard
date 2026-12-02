"use client";
// /app — picks the dashboard for the signed-in member's portal: the homeowner
// home (buyer/seller shell) or the investor business overview (ERP canvas).
import { useApi, Loading } from "@/components/ui";
import Dashboard from "@/components/screens/Dashboard";
import HomeownerDashboard from "@/components/screens/HomeownerDashboard";

export default function Home() {
  const me = useApi<{ persona?: string }>("/api/me");
  if (!me.data) return <div className="page"><Loading rows={6} /></div>;
  return me.data.persona === "homeowner" ? <HomeownerDashboard /> : <Dashboard />;
}
