// lib/supabase-server.ts — Supabase Auth on the server (cookies via @supabase/ssr).
// Auth is ON when NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY are
// set. Without them (local development) the app runs as a single local user.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function authEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: { name: string; value: string; options?: Record<string, unknown> }[]) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options);
        } catch {
          /* called from a Server Component — the proxy refreshes cookies */
        }
      },
    },
  });
}

export type SessionUser = { id: string; email: string; name: string };

export const LOCAL_USER: SessionUser = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "admin@local",
  name: "Administrator",
};

export async function currentUser(): Promise<SessionUser | null> {
  if (!authEnabled()) return LOCAL_USER;
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const meta = (data.user.user_metadata ?? {}) as Record<string, string>;
  return { id: data.user.id, email: data.user.email ?? "", name: meta.full_name || meta.name || (data.user.email ?? "").split("@")[0] };
}
