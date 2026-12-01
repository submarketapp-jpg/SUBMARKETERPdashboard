// app/doc/[doctype]/page.tsx — the generic list page for any DocType.
// List mode: the doctype title + the Desk list. New mode: the Desk form
// (its own header carries "New <doctype>" and the breadcrumb back).
// ?new=1 opens straight into the form — the Desk "New <DocType>" shortcut.
"use client";

import { Suspense, use, useState } from "react";
import { useSearchParams } from "next/navigation";
import DocList from "@/components/DocList";
import DocForm from "@/components/DocForm";

export default function DocListPage({ params }: { params: Promise<{ doctype: string }> }) {
  const { doctype } = use(params);
  const name = decodeURIComponent(doctype);
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <DocListScreen doctype={name} />
    </Suspense>
  );
}

function DocListScreen({ doctype }: { doctype: string }) {
  const search = useSearchParams();
  const [showNew, setShowNew] = useState(search.get("new") === "1");
  if (showNew) {
    return <DocForm doctype={doctype} />;
  }
  return (
    <div>
      <h1>{doctype}</h1>
      <DocList doctype={doctype} onNew={() => setShowNew(true)} />
    </div>
  );
}
