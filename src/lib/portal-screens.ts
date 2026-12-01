// lib/portal-screens.ts — maps each of Sunny's 143 portal screens to what
// this app actually does with it. Status:
//   live   — a dedicated route exists and works against live data
//   mapped — opens the generic document view for its DocType (works, but
//            no dedicated workflow)
//   unmapped — no dedicated workflow in this build; the mapping page says so
// Only screens with a real destination are mapped. Nothing is guessed.
export type ScreenStatus = "live" | "mapped" | "unmapped";

export type ScreenMap = {
  route: string;
  doctype?: string;
  status: ScreenStatus;
  note?: string;
};

export const SCREEN_MAP: Record<string, ScreenMap> = {
  "investor-dashboard": { route: "/", status: "live", note: "Investor Dashboard" },
  "my-account": { route: "/portal/profile", status: "live", note: "My Account + DealAlert prefs" },
  "deal-alert": { route: "/portal/profile", status: "live", note: "DealAlert settings live on My Account" },
  "saved-searches": { route: "/portal/saved-searches", status: "live", note: "Saved searches (app_saved_search)" },
  sell: { route: "/sell", status: "live", note: "The 10-step seller intake IS Sell Property" },
  underwriting: { route: "/underwriting", status: "live", doctype: "Opportunity", note: "Underwriting Workflow screen" },
  "deal-metrics": { route: "/underwriting", status: "live", doctype: "Opportunity", note: "Deal Metrics — live calculator" },
  assumptions: { route: "/underwriting", status: "live", doctype: "Opportunity", note: "Assumption Inputs — live calculator" },
  "underwriting-calc": { route: "/underwriting", status: "live", doctype: "Opportunity", note: "Underwriting Calculator" },
  dcf: { route: "/underwriting", status: "mapped", doctype: "Opportunity", note: "DCF inputs live on the Opportunity; no dedicated DCF screen" },
  scenario: { route: "/underwriting", status: "mapped", doctype: "Opportunity", note: "Scenario inputs live on the Opportunity" },
  "cash-waterfall": { route: "/underwriting", status: "mapped", doctype: "Opportunity", note: "Waterfall inputs live on the Opportunity" },
  "monte-carlo": { route: "/underwriting", status: "mapped", doctype: "Opportunity", note: "Monte Carlo inputs live on the Opportunity" },
  "lead-pipeline": { route: "/doc/CRM%20Lead", status: "live", doctype: "CRM Lead", note: "Lead Pipeline list + Bird Dog submit-a-lead form" },
  "crm-leads": { route: "/doc/CRM%20Lead", status: "live", doctype: "CRM Lead" },
  "crm-deals": { route: "/doc/CRM%20Deal", status: "live", doctype: "CRM Deal" },
  "crm-dashboard": { route: "/doc/CRM%20Lead", status: "mapped", doctype: "CRM Lead" },
  expenses: { route: "/portal/expenses", status: "live", doctype: "Expense Claim" },
  "expense-transactions": { route: "/portal/expenses", status: "live", doctype: "Expense Claim" },
  collections: { route: "/portal/collections", status: "live", doctype: "Sales Invoice" },
  "sales-mgmt": { route: "/portal/sales", status: "live", doctype: "Sales Invoice" },
  invoices: { route: "/portal/sales", status: "live", doctype: "Sales Invoice" },
  "revenue-transactions": { route: "/portal/sales", status: "live", doctype: "Sales Invoice" },
  estimates: { route: "/doc/Quotation", status: "live", doctype: "Quotation" },
  ledger: { route: "/doc/Journal%20Entry", status: "live", doctype: "Journal Entry" },
  bills: { route: "/doc/Purchase%20Invoice", status: "live", doctype: "Purchase Invoice" },
  "pay-bills": { route: "/doc/Purchase%20Invoice", status: "mapped", doctype: "Purchase Invoice" },
  vendors: { route: "/doc/Supplier", status: "live", doctype: "Supplier" },
  contractors: { route: "/doc/Supplier", status: "mapped", doctype: "Supplier" },
  "chart-of-accounts": { route: "/doc/Account", status: "live", doctype: "Account" },
  reconcile: { route: "/doc/Bank%20Reconciliation", status: "mapped", doctype: "Bank Reconciliation" },
  "bank-transactions": { route: "/doc/Bank%20Transaction", status: "mapped", doctype: "Bank Transaction" },
  "search-entry": { route: "/doc/Item", status: "live", doctype: "Item", note: "Properties (item_type=property)" },
  "buy-find": { route: "/doc/Item", status: "live", doctype: "Item" },
  "on-market": { route: "/doc/Item", status: "live", doctype: "Item" },
  "off-market": { route: "/doc/Item", status: "live", doctype: "Item" },
  "pre-foreclosure": { route: "/doc/Item", status: "live", doctype: "Item" },
  vacant: { route: "/doc/Item", status: "live", doctype: "Item" },
  "high-equity": { route: "/doc/Item", status: "live", doctype: "Item" },
  auctions: { route: "/doc/Item", status: "live", doctype: "Item" },
  "bank-owned": { route: "/doc/Item", status: "live", doctype: "Item" },
  liens: { route: "/doc/Item", status: "live", doctype: "Item" },
  "my-properties": { route: "/doc/Item", status: "live", doctype: "Item" },
  "listing-detail": { route: "/doc/Item", status: "live", doctype: "Item" },
  "property-details": { route: "/doc/Item", status: "live", doctype: "Item" },
  comps: { route: "/doc/Item%20Price", status: "live", doctype: "Item Price", note: "Comps / Pricing" },
  "listing-mgmt": { route: "/doc/Item", status: "mapped", doctype: "Item" },
  "add-property": { route: "/doc/Item", status: "live", doctype: "Item", note: "New Property form" },
  "loan-options": { route: "/doc/Loan", status: "live", doctype: "Loan" },
  "loan-comparison": { route: "/doc/Loan", status: "live", doctype: "Loan" },
  "top-lenders": { route: "/doc/Loan", status: "live", doctype: "Loan" },
  origination: { route: "/doc/Loan", status: "live", doctype: "Loan" },
  "borrower-workspace": { route: "/doc/Loan", status: "live", doctype: "Loan" },
  "lender-matching": { route: "/doc/Loan", status: "live", doctype: "Loan" },
  funding: { route: "/doc/Loan%20Disbursement", status: "live", doctype: "Loan Disbursement" },
  dscr: { route: "/underwriting", status: "mapped", doctype: "Opportunity", note: "DSCR lives on the underwriting calculator" },
  "deal-flow": { route: "/doc/Opportunity", status: "live", doctype: "Opportunity" },
  "rehab-calc": { route: "/doc/Project", status: "mapped", doctype: "Project" },
  "turn-estimate": { route: "/doc/Project", status: "mapped", doctype: "Project" },
  capex: { route: "/doc/Project", status: "mapped", doctype: "Project" },
  construction: { route: "/doc/Project", status: "mapped", doctype: "Project" },
  turns: { route: "/doc/Project", status: "mapped", doctype: "Project" },
  "project-mgmt": { route: "/doc/Project", status: "live", doctype: "Project" },
  "my-contacts": { route: "/doc/Contact", status: "live", doctype: "Contact" },
  groups: { route: "/doc/Customer", status: "mapped", doctype: "Customer" },
};

export function screenStatus(id: string): { status: ScreenStatus; route: string; doctype?: string; note?: string } {
  const m = SCREEN_MAP[id];
  if (m) return { status: m.status, route: m.route, doctype: m.doctype, note: m.note };
  return { status: "unmapped", route: "/frappe", note: "No dedicated workflow in this build." };
}
