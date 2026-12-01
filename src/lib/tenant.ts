// lib/tenant.ts — resolve the workspace (tenant) for a request.
// The client sends x-workspace: <slug> (the agua bundle's contract).
// No header -> DEFAULT_WORKSPACE (submarket). Unknown slug -> 404.
// Workspaces live in app_workspace (sql/03_app_tables.sql). The Submarket
// row carries the real tenant id from the Unleashe system so the same
// tenant_id values line up when this deploys against Supabase.
import { pool } from "./db";

export type Workspace = { id: string; slug: string; name: string };

const cache = new Map<string, Workspace>();

export async function resolveWorkspace(
  req: Request
): Promise<Workspace | null> {
  const slug =
    req.headers.get("x-workspace") ||
    process.env.DEFAULT_WORKSPACE ||
    "submarket";
  const hit = cache.get(slug);
  if (hit) return hit;
  const { rows } = await pool.query(
    "select id, slug, name from app_workspace where slug = $1",
    [slug]
  );
  if (rows.length === 0) return null;
  const ws = rows[0] as Workspace;
  cache.set(slug, ws);
  return ws;
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const { rows } = await pool.query(
    "select id, slug, name from app_workspace order by name"
  );
  return rows as Workspace[];
}

export function workspaceError(): Response {
  return Response.json(
    { error: "Unknown workspace. Send a valid x-workspace slug." },
    { status: 404 }
  );
}
