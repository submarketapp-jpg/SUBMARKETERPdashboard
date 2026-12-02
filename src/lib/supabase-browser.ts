// lib/supabase-browser.ts — Supabase Auth in the browser (login/signup pages).
"use client";
import { createBrowserClient } from "@supabase/ssr";
export const authOn = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
let client: ReturnType<typeof createBrowserClient> | null = null;
export function supabaseBrowser() {
  if (!authOn) throw new Error("Sign-in isn't configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return client;
}
