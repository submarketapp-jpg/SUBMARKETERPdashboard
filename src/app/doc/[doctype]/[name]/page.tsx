// app/doc/[doctype]/[name]/page.tsx — the generic form page for one document.
"use client";

import { use } from "react";
import Link from "next/link";
import DocForm from "@/components/DocForm";

export default function DocDetailPage({ params }: { params: Promise<{ doctype: string; name: string }> }) {
  const { doctype, name } = use(params);
  const dt = decodeURIComponent(doctype);
  const nm = decodeURIComponent(name);
  return (
    <div>
      <p className="muted small">
        <Link href={`/doc/${encodeURIComponent(dt)}`}>← {dt}</Link>
      </p>
      <h1>{nm}</h1>
      <DocForm doctype={dt} name={nm} />
    </div>
  );
}
