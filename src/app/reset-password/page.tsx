import { Suspense } from "react";
import Auth from "@/components/screens/Auth";
export const metadata = { title: "Reset password — Submarket" };
export default function Page() { return <Suspense><Auth mode="update" /></Suspense>; }
