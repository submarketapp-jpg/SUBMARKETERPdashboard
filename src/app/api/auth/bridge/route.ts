// POST /api/auth/bridge — the marketing site's sign-up and log-in forms call
// this so the account they create is a real Supabase account, and the
// session cookie is set before onboarding starts. Onboarding then runs
// unchanged on the marketing site and ends in /app already signed in.
//   { mode: "signup", email, password, first?, last?, role? }
//   { mode: "login",  email, password }
// Sign-up uses the service-role admin API with email_confirm so the person is
// signed in immediately (the marketing flow has no "check your inbox" step);
// set AUTH_REQUIRE_EMAIL_CONFIRM=1 to send a confirmation email instead.
import { supabaseServer, authEnabled } from "@/lib/supabase-server";

type Body = { mode?: string; email?: string; password?: string; first?: string; last?: string; role?: string };

const json = (d: unknown, status = 200) => Response.json(d, { status });

export async function POST(req: Request) {
  let b: Body;
  try {
    b = (await req.json()) as Body;
  } catch {
    return json({ ok: false, error: "Bad request" }, 400);
  }
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: "Enter a valid email address.", field: "email" });
  if (password.length < 8) return json({ ok: false, error: "Use at least 8 characters.", field: "password" });
  // Local development without Supabase: accept, the app runs as local admin.
  if (!authEnabled()) return json({ ok: true, local: true, user: { email, roles: b.role ? [b.role] : [] } });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const full_name = [b.first, b.last].filter(Boolean).join(" ").trim();
  const sb = await supabaseServer();

  if (b.mode === "signup") {
    if (service && process.env.AUTH_REQUIRE_EMAIL_CONFIRM !== "1") {
      const r = await fetch(`${url}/auth/v1/admin/users`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: service, authorization: `Bearer ${service}` },
        body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name, role: b.role ?? "", source: "marketing-onboarding" } }),
      });
      if (!r.ok) {
        const e = (await r.json().catch(() => ({}))) as { msg?: string; message?: string; error_code?: string };
        const msg = e.msg || e.message || "Could not create the account.";
        if (r.status === 422 || /already|registered|exists/i.test(msg)) return json({ ok: false, error: "An account with this email already exists. Log in instead.", field: "email" });
        return json({ ok: false, error: msg });
      }
    } else {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, role: b.role ?? "" }, emailRedirectTo: `${new URL(req.url).origin}/auth/callback?next=/app` } });
      if (error) return json({ ok: false, error: /already/i.test(error.message) ? "An account with this email already exists. Log in instead." : error.message, field: "email" });
      if (!data.session) return json({ ok: false, confirm: true, error: `We sent a confirmation link to ${email}. Open it, then log in to continue.` });
      return json({ ok: true, user: { email, roles: b.role ? [b.role] : [] } });
    }
  }
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) return json({ ok: false, error: b.mode === "signup" ? "Account created, but sign-in failed. Log in to continue." : "That email and password do not match an account." });
  const meta = (data.user.user_metadata ?? {}) as Record<string, string>;
  const [first, ...rest] = String(meta.full_name || email.split("@")[0]).split(" ");
  return json({ ok: true, user: { email, first, last: rest.join(" "), roles: meta.role ? [meta.role] : [] } });
}
