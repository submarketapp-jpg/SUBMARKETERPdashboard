"use client";
// Routes a DocType list to its QuickBooks-style center when one exists,
// otherwise to the Desk ListView.
import { Suspense } from "react";
import ListView from "@/components/desk/ListView";
import { Loading } from "@/components/ui";
import { LIST_SCREENS } from "./registry";
export default function DocList({ doctype }: { doctype: string }) {
  const Custom = LIST_SCREENS[doctype];
  return <Suspense fallback={<div className="page"><Loading /></div>}>{Custom ? <Custom /> : <ListView doctype={doctype} />}</Suspense>;
}
