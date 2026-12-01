// app/doc/[doctype]/page.tsx — the generic list page for any DocType.
// List mode: the doctype title + the Desk list. New mode: the Desk form
// (its own header carries "New <doctype>" and the breadcrumb back).
// ?new=1 opens straight into the form — the Desk "New <DocType>" shortcut.
// The page names itself — headline + breadcrumbs (Submarket / <section> /
// <DocType>) — which is exactly why the sidebar carries no title.
"use client";

import { Suspense, use, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import DocList from "@/components/DocList";
import DocForm from "@/components/DocForm";
import { sectionForDoctype } from "@/lib/nav";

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
  const section = sectionForDoctype(doctype);
  if (showNew) {
    return <DocForm doctype={doctype} />;
  }
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Submarket</Link>
            {section && (
              <>
                <span className="sep" aria-hidden>/</span>
                <span>{section}</span>
              </>
            )}
            <span className="sep" aria-hidden>/</span>
            <span className="cur">{doctype}</span>
          </div>
          <h1>{doctype}</h1>
        </div>
      </div>
      <DocList doctype={doctype} onNew={() => setShowNew(true)} />
    </div>
  );
}
