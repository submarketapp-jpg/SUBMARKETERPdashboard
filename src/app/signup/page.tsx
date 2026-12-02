import { Suspense } from "react";
import Auth from "@/components/screens/Auth";
export const metadata = { title: "Create account — Submarket" };
export default function Page() { return <Suspense><Auth mode="signup" /></Suspense>; }
