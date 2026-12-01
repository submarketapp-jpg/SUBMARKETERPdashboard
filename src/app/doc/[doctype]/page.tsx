// app/doc/[doctype]/page.tsx — the generic list page for any DocType.
"use client";

import { Suspense, use, useState } from "react";
import DocList from "@/components/DocList";
import DocForm from "@/components/DocForm";

export default function DocListPage({ params }: { params: Promise<{ doctype: string }> }) {
  const { doctype } = use(params);
  const name = decodeURIComponent(doctype);
  const [showNew, setShowNew] = useState(false);
  return (
    <div>
      <h1>{name}</h1>
      {showNew ? (
        <>
          <button className="btn" onClick={() => setShowNew(false)}>← Back to list</button>
          <div style={{ marginTop: 16 }}>
            <DocForm doctype={name} />
          </div>
        </>
      ) : (
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <DocList doctype={name} onNew={() => setShowNew(true)} />
        </Suspense>
      )}
    </div>
  );
}
