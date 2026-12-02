"use client";
// Routes a DocType record to its QuickBooks transaction form when one exists
// (invoice, bill, expense, check, receipt, payment…), else the Desk FormView.
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import FormView from "@/components/desk/FormView";
import { Loading } from "@/components/ui";
import { FORM_SCREENS } from "./registry";
function Inner({ doctype, name }: { doctype: string; name: string | null }) {
  const params = useSearchParams();
  const pick = FORM_SCREENS[doctype];
  const Custom = pick ? pick(params.get("kind")) : null;
  if (Custom && params.get("desk") !== "1") return <Custom doctype={doctype} name={name} />;
  return <FormView doctype={doctype} name={name} />;
}
export default function DocForm(p: { doctype: string; name: string | null }) {
  return <Suspense fallback={<div className="page"><Loading rows={8} /></div>}><Inner {...p} /></Suspense>;
}
