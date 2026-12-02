import { Suspense } from "react";
import HomeSale from "@/components/screens/HomeSale";
export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  return <Suspense><HomeSale tab={tab?.[0] ?? ""} /></Suspense>;
}
