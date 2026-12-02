// Lending starter data: the loan programs a real-estate lender actually
// offers (Loan Product), plus Loan Purpose and Loan Document Type masters.
// Idempotent — skips rows that already exist — so it runs from the setup
// wizard and again from Lending settings for older companies.
import type { PoolClient } from "pg";
import { insertDoc } from "./doc";

type P = { code: string; name: string; rate: number; max: number; amort: string; purpose: string; term: [number, number]; ltv: number; points: number; lien?: string };
export const LOAN_PRODUCTS: P[] = [
  { code: "FIX-FLIP", name: "Fix & Flip", rate: 11.5, max: 2_000_000, amort: "interest_only", purpose: "rehab", term: [6, 18], ltv: 90, points: 2 },
  { code: "DSCR-30", name: "DSCR Rental 30-Year", rate: 7.75, max: 3_000_000, amort: "equal_installments", purpose: "purchase", term: [360, 360], ltv: 80, points: 1 },
  { code: "BRIDGE", name: "Bridge Loan", rate: 10.5, max: 5_000_000, amort: "interest_only", purpose: "bridge", term: [12, 24], ltv: 75, points: 2 },
  { code: "CONSTRUCT", name: "Ground-Up Construction", rate: 12, max: 5_000_000, amort: "interest_only", purpose: "construction", term: [12, 24], ltv: 85, points: 2.5 },
  { code: "CASH-OUT", name: "Cash-Out Refinance", rate: 8.25, max: 3_000_000, amort: "equal_installments", purpose: "refinance_cash_out", term: [360, 360], ltv: 75, points: 1 },
  { code: "LAND", name: "Land Loan", rate: 12.5, max: 1_000_000, amort: "balloon", purpose: "land", term: [12, 60], ltv: 60, points: 3 },
  { code: "PMN", name: "Private Money Note", rate: 10, max: 1_000_000, amort: "interest_only", purpose: "acquisition", term: [6, 36], ltv: 70, points: 0, lien: "first" },
];
const PURPOSES = ["Purchase", "Rehab", "Refinance", "Cash-Out Refinance", "Bridge", "New Construction", "Land Acquisition", "Portfolio"];
const DOC_TYPES = ["Photo ID", "Purchase Contract", "Scope of Work", "Proof of Funds", "Bank Statements", "Entity Documents", "Insurance Binder", "Appraisal", "Title Commitment", "Track Record / REO Schedule", "Rent Roll", "Lease Agreements"];

export async function seedLending(client: PoolClient, tenantId: string, company: string) {
  const exists = async (table: string, name: string) => (await client.query(`select 1 from ${table} where tenant_id=$1 and name=$2`, [tenantId, name])).rows.length > 0;
  let created = 0;
  for (const p of PURPOSES) if (!(await exists("loan_purpose", p))) { await insertDoc(client, tenantId, "Loan Purpose", { loan_purpose: p }); created++; }
  for (const d of DOC_TYPES) if (!(await exists("loan_document_type", d))) { await insertDoc(client, tenantId, "Loan Document Type", { loan_document_type: d }); created++; }
  for (const p of LOAN_PRODUCTS) {
    const code = p.code;
    if (await exists("loan_product", code)) continue;
    await insertDoc(client, tenantId, "Loan Product", {
      product_code: code, product_name: p.name, company, rate_of_interest: p.rate, maximum_loan_amount: p.max * 100,
      is_term_loan: 1, amortization_type: p.amort, loan_purpose: p.purpose, term_min_months: p.term[0], term_max_months: p.term[1],
      ltv_max_pct: p.ltv, points_pct: p.points, lien_position: p.lien ?? "first", interest_type: "fixed",
    });
    created++;
  }
  return { created };
}
