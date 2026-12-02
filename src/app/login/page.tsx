import { Suspense } from "react";
import Auth from "@/components/screens/Auth";
export const metadata = { title: "Sign in — Submarket" };
export default function Page() { return <Suspense><Auth mode="login" /></Suspense>; }
