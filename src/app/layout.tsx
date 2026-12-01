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
    <html lang="en">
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
