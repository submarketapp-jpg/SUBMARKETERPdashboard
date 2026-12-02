"use client";
import { Suspense, use } from "react";
import { ReportView } from "@/components/screens/Reports";
export default function Page({ params }: { params: Promise<{ report: string }> }) {
  const { report } = use(params);
  return <Suspense><ReportView report={report} /></Suspense>;
}
