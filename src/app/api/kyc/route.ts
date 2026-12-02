// /api/kyc — the in-portal verification file (Identity, AML, Investor
// status, Seller authority, Entity). One row per section in app_kyc; every
// change is logged in app_kyc_log.
// GET → { sections: {identity:{data,status}, …}, derived: {accredited, basis,
//        misses, regCf}, persona }
// PUT { section, data, submit? } → saves (and submits) one section.
// Sensitive numbers: full SSN/TIN and ID numbers are never stored — only the
// last four digits and a SHA-256 fingerprint (for duplicate detection).
import { createHash } from "node:crypto";
import { handler, readJson } from "@/lib/route";
import { accreditedStatus, regCfLimit, missingFields, IDENTITY_REQUIRED, AML_REQUIRED, ageFromDob, type InvestorData } from "@/lib/kyc";

const SECTIONS = ["identity", "aml", "investor", "seller", "entity"] as const;
type Section = (typeof SECTIONS)[number];

function scrub(data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data };
  for (const [full, last4] of [["tax_id", "tax_id_last4"], ["id_number", "id_number_last4"], ["ein", "ein_last4"]] as const) {
    const v = String(out[full] ?? "").replace(/[^0-9A-Za-z]/g, "");
    if (v) {
      out[last4] = v.slice(-4);
      out[`${full}_fp`] = createHash("sha256").update(v).digest("hex").slice(0, 16);
    }
    delete out[full];
  }
  return out;
}

function validate(section: Section, d: Record<string, unknown>): string[] {
  const errs: string[] = [];
  if (section === "identity") {
    for (const k of missingFields(d, IDENTITY_REQUIRED)) errs.push(k);
    const age = d.dob ? ageFromDob(String(d.dob)) : null;
    if (d.dob && (age === null || age < 18)) errs.push("dob:You must be 18 or older.");
  }
  if (section === "aml") {
    for (const k of missingFields(d, AML_REQUIRED)) errs.push(k);
    if (d.sanctions_attest !== true) errs.push("sanctions_attest:Confirm the sanctions statement.");
  }
  if (section === "investor") {
    if (!d.filing) errs.push("filing");
    if (d.net_worth === undefined || d.net_worth === "") errs.push("net_worth");
    if (d.income_y1 === undefined || d.income_y1 === "") errs.push("income_y1");
    const ack = (d.acknowledgements ?? {}) as Record<string, boolean>;
    for (const k of ["illiquid", "loss", "limits", "resale"]) if (!ack[k]) errs.push(`ack_${k}:Required`);
  }
  if (section === "seller") {
    if (!d.title_holder) errs.push("title_holder");
    if (!d.authority) errs.push("authority");
  }
  if (section === "entity") {
    for (const k of ["entity_name", "entity_kind", "formation_state", "ein_last4"]) if (!d[k]) errs.push(k);
    const owners = Array.isArray(d.owners) ? d.owners : [];
    if (!owners.length) errs.push("owners:List every person who owns 25% or more, and one person with control.");
  }
  return errs;
}

export const GET = handler(async (c, t, _req, _p, user) => {
  const { rows } = await c.query(`select section, data, status, accredited, accredited_basis, reg_cf_limit_cents, review_note, submitted_at, verified_at, updated_at from app_kyc where user_id=$1 and tenant_id=$2`, [user.id, t]);
  const sections: Record<string, unknown> = {};
  for (const r of rows) sections[r.section] = r;
  const inv = (sections.investor as { data?: InvestorData } | undefined)?.data ?? {};
  const acc = accreditedStatus(inv);
  const cf = regCfLimit(inv, acc.accredited);
  const { rows: m } = await c.query(`select persona, onboarding from app_member where user_id=$1 and tenant_id=$2`, [user.id, t]);
  return { sections, derived: { ...acc, regCf: { ...cf, limit: cf.unlimited ? null : cf.limit, remaining: cf.unlimited ? null : cf.remaining } }, persona: m[0]?.persona ?? "investor", onboarding: m[0]?.onboarding ?? {} };
});

export const PUT = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const section = String(b.section) as Section;
  if (!SECTIONS.includes(section)) throw new Error("Unknown verification section");
  const data = scrub((b.data ?? {}) as Record<string, unknown>);
  const { rows: prev } = await c.query(`select data, status from app_kyc where user_id=$1 and tenant_id=$2 and section=$3`, [user.id, t, section]);
  const merged = { ...((prev[0]?.data as Record<string, unknown>) ?? {}), ...data };
  if (prev[0]?.status === "verified" && b.submit) throw new Error("This section is already verified. Contact support to change it.");
  let status = prev[0]?.status === "verified" ? "verified" : "draft";
  if (b.submit) {
    const errs = validate(section, merged);
    if (errs.length) return Response.json({ error: "Some answers are missing.", fields: errs }, { status: 422 });
    status = "submitted";
  }
  let accredited: boolean | null = null, basis: string | null = null, cfLimit: number | null = null;
  if (section === "investor") {
    const a = accreditedStatus(merged as InvestorData);
    const cf = regCfLimit(merged as InvestorData, a.accredited);
    accredited = a.accredited;
    basis = a.basis.join("; ") || null;
    cfLimit = cf.unlimited ? null : cf.limit;
  }
  await c.query(
    `insert into app_kyc (user_id, tenant_id, section, data, status, accredited, accredited_basis, reg_cf_limit_cents, submitted_at, updated_at)
     values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8, case when $5='submitted' then now() end, now())
     on conflict (user_id, tenant_id, section) do update set data=excluded.data, status=excluded.status, accredited=excluded.accredited,
       accredited_basis=excluded.accredited_basis, reg_cf_limit_cents=excluded.reg_cf_limit_cents,
       submitted_at=coalesce(excluded.submitted_at, app_kyc.submitted_at), updated_at=now()`,
    [user.id, t, section, JSON.stringify(merged), status, accredited, basis, cfLimit]
  );
  await c.query(`insert into app_kyc_log (user_id, tenant_id, section, action, actor, detail) values ($1,$2,$3,$4,$5,$6::jsonb)`, [
    user.id, t, section, b.submit ? "submit" : "save", user.email, JSON.stringify({ fields: Object.keys(data) }),
  ]);
  return { ok: true, status, accredited, basis, reg_cf_limit_cents: cfLimit };
});
