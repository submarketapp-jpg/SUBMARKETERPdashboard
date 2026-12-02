// /auth/signout — end the Supabase session (GET from the profile menu, or POST).
import { NextResponse } from "next/server";
import { supabaseServer, authEnabled } from "@/lib/supabase-server";
async function out(req: Request) {
  if (authEnabled()) await (await supabaseServer()).auth.signOut();
  return NextResponse.redirect(new URL("/login?signed_out=1", req.url), { status: 303 });
}
export const GET = out;
export const POST = out;
