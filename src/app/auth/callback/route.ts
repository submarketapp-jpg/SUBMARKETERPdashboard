// /auth/callback — email confirmation, magic link, OAuth and password-reset
// links land here with ?code=; exchange it for a session cookie, then go on.
import { NextResponse } from "next/server";
import { supabaseServer, authEnabled } from "@/lib/supabase-server";
export async function GET(req: Request) {
  const u = new URL(req.url);
  const next = u.searchParams.get("next") || "/app";
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/app";
  const code = u.searchParams.get("code");
  if (authEnabled() && code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error.message)}`, u.origin));
  }
  return NextResponse.redirect(new URL(safe, u.origin));
}
