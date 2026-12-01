import "./globals.css";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";
import { Suspense } from "react";

export const metadata = {
  title: "Submarket | Operations Workspace",
  description: "Operations workspace for Submarket — every DocType, every workflow, married to the unified schema.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // rail-collapsed on <html>: the sidebar always paints collapsed — it
    // opens only on a click of the ONE toggle, which lives inside the
    // sidebar itself (top-left of the side rail / bottom of the icon rail),
    // never in the header. The rails store's class-sync effect keeps this
    // class in step afterwards.
    <html lang="en" className="rail-collapsed">
      <body>
        <div className="shell">
          <Suspense fallback={null}>
            <Sidebar />
          </Suspense>
          <div className="main">
            <TopBar />
            <main className="content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
