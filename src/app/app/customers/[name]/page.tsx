"use client";
import { Suspense, use } from "react";
import PartyProfile from "@/components/screens/PartyProfile";
export default function Page({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  return <Suspense><PartyProfile kind="customer" name={decodeURIComponent(name)} /></Suspense>;
}
