// lib/kyc.ts — KYC / AML and investor-status rules.
// Sources (checked Dec 2026):
//   • Reg CF investment limits — 17 CFR 227.100(a)(2):
//     either income or net worth < $124,000 → greater of $2,500 or 5% of the
//     greater of income / net worth; both ≥ $124,000 → 10% of the greater,
//     capped at $124,000. Rolling 12 months, across all Reg CF offerings.
//     Accredited investors have no Reg CF limit.
//   • Accredited investor (natural person) — 17 CFR 230.501(a):
//     (a)(5) net worth > $1,000,000 excluding primary residence (alone or
//     with spouse / spousal equivalent); (a)(6) income > $200,000 (or
//     $300,000 joint) in each of the two most recent years with a reasonable
//     expectation of the same this year; (a)(10) Series 7, 65 or 82 in good
//     standing; (a)(4) director / executive officer / GP of the issuer;
//     (a)(11) knowledgeable employee of a private fund; (a)(13) family client.
//   • Rule 506(c) requires the issuer to take reasonable steps to VERIFY
//     accredited status (tax returns, bank / brokerage statements and a
//     credit report, a third-party letter from a CPA, attorney, RIA or
//     broker-dealer, or a license check). 506(b) allows self-certification
//     but caps non-accredited purchasers at 35.
// Money is integer cents everywhere.

export const REG_CF = { threshold: 124_000_00, floor: 2_500_00, cap: 124_000_00 } as const;
export const ACCREDITED = { netWorth: 1_000_000_00, income: 200_000_00, jointIncome: 300_000_00 } as const;

export type InvestorData = {
  filing?: "individual" | "joint";
  income_y1?: number; // cents, most recent full year
  income_y2?: number; // cents, year before
  income_expected?: number; // cents, current year expectation
  net_worth?: number; // cents, EXCLUDING primary residence
  primary_residence_value?: number;
  primary_residence_debt?: number;
  licenses?: string[]; // "Series 7" | "Series 65" | "Series 82"
  license_crd?: string;
  insider_of_issuer?: boolean;
  knowledgeable_employee?: boolean;
  family_client?: boolean;
  cf_invested_12m?: number; // cents already invested in Reg CF in last 12 months
  verification_method?: string; // 506(c) evidence route
  entity_type?: string;
  entity_assets?: number;
  experience?: string;
  objectives?: string[];
  risk_tolerance?: string;
  horizon?: string;
  liquid_net_worth?: number;
  acknowledgements?: Record<string, boolean>;
};

export type AccreditedResult = { accredited: boolean; basis: string[]; misses: string[] };

export function accreditedStatus(d: InvestorData): AccreditedResult {
  const basis: string[] = [];
  const misses: string[] = [];
  const joint = d.filing === "joint";
  const incomeBar = joint ? ACCREDITED.jointIncome : ACCREDITED.income;
  if ((d.net_worth ?? 0) > ACCREDITED.netWorth) basis.push("Net worth over $1,000,000 excluding primary residence — Rule 501(a)(5)");
  else misses.push("Net worth (excluding primary residence) is not over $1,000,000");
  const y1 = d.income_y1 ?? 0, y2 = d.income_y2 ?? 0, ye = d.income_expected ?? 0;
  if (y1 > incomeBar && y2 > incomeBar && ye > incomeBar) basis.push(`${joint ? "Joint income over $300,000" : "Income over $200,000"} in each of the last two years, same expected this year — Rule 501(a)(6)`);
  else misses.push(`${joint ? "Joint income" : "Income"} was not over ${joint ? "$300,000" : "$200,000"} in both prior years and expected this year`);
  const lic = (d.licenses ?? []).filter((l) => ["Series 7", "Series 65", "Series 82"].includes(l));
  if (lic.length) basis.push(`${lic.join(", ")} in good standing — Rule 501(a)(10)`);
  if (d.insider_of_issuer) basis.push("Director, executive officer or general partner of the issuer — Rule 501(a)(4)");
  if (d.knowledgeable_employee) basis.push("Knowledgeable employee of a private fund — Rule 501(a)(11)");
  if (d.family_client) basis.push("Family client of a qualifying family office — Rule 501(a)(13)");
  return { accredited: basis.length > 0, basis, misses };
}

export type RegCfResult = { limit: number; remaining: number; rule: string; unlimited: boolean };

export function regCfLimit(d: InvestorData, accredited: boolean): RegCfResult {
  if (accredited) return { limit: Infinity, remaining: Infinity, rule: "Accredited investors have no Regulation Crowdfunding limit.", unlimited: true };
  const income = d.income_y1 ?? 0;
  const nw = d.net_worth ?? 0;
  const greater = Math.max(income, nw);
  let limit: number;
  let rule: string;
  if (income < REG_CF.threshold || nw < REG_CF.threshold) {
    limit = Math.max(REG_CF.floor, Math.round(greater * 0.05));
    rule = "Income or net worth is under $124,000: the greater of $2,500 or 5% of the greater of income or net worth — 17 CFR 227.100(a)(2)(i).";
  } else {
    limit = Math.min(REG_CF.cap, Math.round(greater * 0.1));
    rule = "Income and net worth are both $124,000 or more: 10% of the greater, capped at $124,000 — 17 CFR 227.100(a)(2)(ii).";
  }
  limit = Math.min(limit, REG_CF.cap);
  const remaining = Math.max(0, limit - (d.cf_invested_12m ?? 0));
  return { limit, remaining, rule, unlimited: false };
}

// Identity (CIP) — the minimum a covered institution collects under
// 31 CFR 1020.220: name, date of birth, address, identification number.
export const IDENTITY_REQUIRED = ["legal_first", "legal_last", "dob", "street", "city", "state", "zip", "tax_id_type", "tax_id_last4", "id_type", "id_number_last4", "citizenship"] as const;
export const AML_REQUIRED = ["source_of_funds", "pep", "sanctions_attest", "occupation"] as const;

export function missingFields(data: Record<string, unknown>, req: readonly string[]): string[] {
  return req.filter((k) => {
    const v = data[k];
    return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
  });
}

export function ageFromDob(dob: string): number | null {
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a;
}

export const VERIFICATION_METHODS = [
  { id: "self", label: "Self-certify (Rule 506(b) offerings only)" },
  { id: "tax", label: "IRS forms for the last two years (W-2, 1099, K-1 or Form 1040) — income test" },
  { id: "statements", label: "Bank, brokerage and asset statements from the last 3 months plus a credit report — net worth test" },
  { id: "letter", label: "Written confirmation from a CPA, attorney, registered investment adviser or broker-dealer dated within 90 days" },
  { id: "license", label: "FINRA BrokerCheck / IAPD license check (Series 7, 65 or 82)" },
];
