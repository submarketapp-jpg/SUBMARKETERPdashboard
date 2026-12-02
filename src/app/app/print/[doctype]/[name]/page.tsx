import { notFound } from "next/navigation";
import { resolveDocType } from "@/lib/meta";
import PrintView from "@/components/screens/PrintView";
export default async function Page({ params }: { params: Promise<{ doctype: string; name: string }> }) {
  const { doctype, name } = await params;
  const dt = resolveDocType(decodeURIComponent(doctype));
  if (!dt) notFound();
  return <PrintView doctype={dt} name={decodeURIComponent(name)} />;
}
