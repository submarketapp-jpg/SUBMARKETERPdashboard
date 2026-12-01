// lib/db.ts — Postgres access for the Operations Workspace.
// One pool against DATABASE_URL (local preview Postgres now, Supabase later).
// Tenant isolation is enforced twice: every query filters tenant_id explicitly,
// and each checkout sets app.tenant_id so the RLS policies (which read
// auth.jwt() ->> 'tenant_id') hold as well. Locally, sql/04_local_auth_shim.sql
// defines auth.jwt() from the session setting; Supabase provides it natively.
import { Pool, PoolClient } from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set (see .env.example)");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

export type TenantCtx = { tenantId: string; workspace: string };

export async function withTenant<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    return await fn(client);
  } finally {
    client.release();
  }
}

// A single-statement read with explicit tenant scoping (no client checkout).
export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const { rows } = await pool.query(text, params as never[]);
  return rows as T[];
}

export function isPgError(e: unknown): e is { code?: string; message: string } {
  return typeof e === "object" && e !== null && "message" in e;
}

export function pgErrorMessage(e: unknown): string {
  if (isPgError(e)) return e.message;
  return String(e);
}
