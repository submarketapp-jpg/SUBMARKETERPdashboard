// app/frappe/sidebars/page.tsx — the Desk Workspaces screen: the 37
// workspaces from app_desk_workspace rendered screen by screen (shortcuts,
// card links, live counts) — not a flat dump of repo paths. The raw
// source lists stay, collapsed, inside the screen.
"use client";

import WorkspacesScreen from "@/components/WorkspacesScreen";

export default function SidebarsPage() {
  return <WorkspacesScreen />;
}
