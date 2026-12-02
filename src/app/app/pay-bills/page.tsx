import { Suspense } from "react";
import PaymentForm from "@/components/screens/PaymentForm";
export default function Page() { return <Suspense><PaymentForm name={null} kind="pay" /></Suspense>; }
