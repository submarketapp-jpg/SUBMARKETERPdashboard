// lib/db.ts — Postgres access (local Postgres in dev, Supabase in production).
// One lazily-created pool against DATABASE_URL. On Vercel use the Supabase
// *transaction pooler* URL (port 6543). Tenant isolation is enforced twice:
// every query filters tenant_id explicitly, and each checkout sets
// app.tenant_id so the RLS policies hold as well.
import { Pool, PoolClient, types } from "pg";

// Dates stay ISO strings (YYYY-MM-DD) end to end, like Frappe; bigint cents
// come back as JS numbers (safe up to 2^53 cents).
types.setTypeParser(1082, (v: string) => v);
types.setTypeParser(20, (v: string) => Number(v));
types.setTypeParser(1700, (v: string) => Number(v));

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

function makePool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  const local = /localhost|127\.0\.0\.1/.test(url);
  // node-pg treats ?sslmode=require as verify-full and rejects Supabase's
  // pooler certificate chain; TLS is configured below instead.
  const conn = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
  return new Pool({
    connectionString: conn,
    max: Number(process.env.PG_POOL_MAX ?? (local ? 10 : 5)),
    idleTimeoutMillis: 30_000,
    ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
  });
}

export function getPool(): Pool {
  if (!globalThis.__pgPool) globalThis.__pgPool = makePool();
  return globalThis.__pgPool;
}

// Proxy so existing `pool.query(...)` call sites keep working, lazily.
export const pool = new Proxy({} as Pool, {
  get(_t, prop) {
    const p = getPool() as unknown as Record<string | symbol, unknown>;
    const v = p[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(p) : v;
  },
});

export type TenantCtx = { tenantId: string; workspace: string };

export async function withTenant<T>(tenantId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("select set_config('app.tenant_id', $1, false)", [tenantId]);
    return await fn(client);
  } finally {
    await client.query("select set_config('app.tenant_id', '', false)").catch(() => {});
    client.release();
  }
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const { rows } = await getPool().query(text, params as never[]);
  return rows as T[];
}

export function isPgError(e: unknown): e is { code?: string; message: string } {
  return typeof e === "object" && e !== null && "message" in e;
}

export function pgErrorMessage(e: unknown): string {
  return isPgError(e) ? e.message : String(e);
}
