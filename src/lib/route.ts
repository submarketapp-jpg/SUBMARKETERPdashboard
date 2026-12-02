// lib/route.ts — shared handler plumbing for every /api route.
// Resolves the signed-in user + workspace, opens a tenant-scoped client
// (RLS context set per checkout), runs the handler, maps errors to JSON.
import { PoolClient } from "pg";
import { withTenant } from "./db";
import { resolveWorkspace, workspaceError } from "./tenant";
import type { SessionUser } from "./supabase-server";

export type Handler<T = unknown> = (
  client: PoolClient,
  tenantId: string,
  req: Request,
  params: Record<string, string>,
  user: SessionUser & { role: string }
) => Promise<T>;

export function ok(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export function err(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

export function handler(fn: Handler) {
  return async (req: Request, ctx: { params: Promise<any> }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      const ws = await resolveWorkspace(req);
      if (!ws) return workspaceError();
      const params = await ctx.params;
      const result = await withTenant(ws.id, (client) => fn(client, ws.id, req, params, { ...ws.user, role: ws.role }));
      if (result instanceof Response) return result;
      return ok(result);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = /not found|Unknown DocType|Unknown workspace/i.test(msg) ? 404 : /permission|not allowed/i.test(msg) ? 403 : 400;
      return err(msg, status);
    }
  };
}

export function publicHandler(fn: () => Promise<unknown> | unknown) {
  return async () => {
    try {
      return ok(await fn());
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e), 500);
    }
  };
}

export function parseQuery(req: Request): URLSearchParams {
  return new URL(req.url).searchParams;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) throw new Error("Request body must be a JSON object");
    return body as Record<string, unknown>;
  } catch (e) {
    if (e instanceof Error && e.message === "Request body must be a JSON object") throw e;
    throw new Error("Request body is not valid JSON");
  }
}
