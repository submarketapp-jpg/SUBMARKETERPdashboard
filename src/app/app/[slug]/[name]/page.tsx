import { notFound } from "next/navigation";
import { resolveDocType } from "@/lib/meta";
import DocForm from "@/components/screens/DocForm";
export default async function Page({ params }: { params: Promise<{ slug: string; name: string }> }) {
  const { slug, name } = await params;
  const doctype = resolveDocType(decodeURIComponent(slug));
  if (!doctype) notFound();
  return <DocForm doctype={doctype} name={decodeURIComponent(name)} />;
}
