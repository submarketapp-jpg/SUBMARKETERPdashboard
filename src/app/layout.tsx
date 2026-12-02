import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Submarket — Real estate ERP", description: "Investing, lending, accounting, CRM and inventory in one place." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
