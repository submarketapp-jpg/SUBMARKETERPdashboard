// app/doc/[doctype]/[name]/page.tsx — the generic form page for one document.
// The Desk form header (crumbs, title, status, actions) lives inside DocForm.
// [name] = "new" opens the new form (Desk's /app/<doctype>/new); ?from=
// <Doctype>/<name> pre-fills it from that document (open_mapped_doc).
"use client";

import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import DocForm from "@/components/DocForm";

export default function DocDetailPage({ params }: { params: Promise<{ doctype: string; name: string }> }) {
  const { doctype, name } = use(params);
  const dt = decodeURIComponent(doctype);
  const nm = decodeURIComponent(name);
  if (nm === "new") {
    return (
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <NewDocPage doctype={dt} />
      </Suspense>
    );
  }
  return <DocForm doctype={dt} name={nm} />;
}

function NewDocPage({ doctype }: { doctype: string }) {
  const search = useSearchParams();
  const from = search.get("from") ?? "";
  // "<Doctype>/<name>" — the doctype may contain spaces; split on the
  // first "/" (record names can contain "/" too).
  const slash = from.indexOf("/");
  const mapFromSource = slash > 0
    ? { doctype: from.slice(0, slash), name: from.slice(slash + 1) }
    : undefined;
  return <DocForm doctype={doctype} mapFromSource={mapFromSource} />;
}
