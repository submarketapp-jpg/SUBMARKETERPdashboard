import { notFound } from "next/navigation";
import { resolveDocType } from "@/lib/meta";
import DocList from "@/components/screens/DocList";
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doctype = resolveDocType(decodeURIComponent(slug));
  if (!doctype) notFound();
  return <DocList doctype={doctype} />;
}
