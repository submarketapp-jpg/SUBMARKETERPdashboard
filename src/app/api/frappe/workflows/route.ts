// GET /api/frappe/workflows — the implemented workflow crosswalk: every
// conversion, approval, POS flow, submit/cancel bridge and calculator in
// this app, with the DocTypes it covers and the ledger rule it follows.
// Anything a Frappe controller does that is NOT here is listed as
// unimplemented with its source location, never hidden.
import { handler } from "@/lib/route";
import hooksData from "@/lib/hooks-data.json";

const IMPLEMENTED = [
  { id: "lead-to-deal", name: "CRM Lead -> CRM Deal", doctypes: ["CRM Lead", "CRM Deal", "CRM Organization"], ledger: "none", note: "One transaction; reuses the organization and returns the existing deal on retry." },
  { id: "quotation-to-order", name: "Quotation -> Sales Order + Sales Invoice (draft)", doctypes: ["Quotation", "Sales Order", "Sales Invoice"], ledger: "none until invoice submit", note: "Requires a submitted quotation; repeat returns the existing order and invoice." },
  { id: "expense-approval", name: "Expense Claim approve / reject", doctypes: ["Expense Claim"], ledger: "none — approval does NOT post", note: "Sets approval_status only. Payment posts separately via Payment Entry." },
  { id: "pos-open-close", name: "POS Opening Entry / POS Closing Entry", doctypes: ["POS Opening Entry", "POS Closing Entry", "POS Invoice"], ledger: "via POS Invoice submit", note: "Close totals submitted POS Invoices in the period by mode of payment." },
  { id: "submit-cancel", name: "Submit / Cancel (docstatus 0->1 / 1->2)", doctypes: ["Sales Invoice", "Purchase Invoice", "Payment Entry", "Loan Disbursement", "Loan Repayment", "Journal Entry", "Expense Claim", "Quotation", "Sales Order"], ledger: "acct_post_entry / acct_reverse_entry", note: "A submit that cannot post never flips docstatus. Cancel reverses the journal first. Expense Claim submit requires Approved/Rejected approval status and posts Dr expense lines / Cr payable account with the employee as party." },
  { id: "receive-payment", name: "Receive payment against a Sales Invoice", doctypes: ["Payment Entry", "Sales Invoice"], ledger: "acct_post_entry", note: "Creates + submits a Payment Entry (Receive), then applies it to the invoice's paid/outstanding amounts." },
  { id: "loan-schedule", name: "Loan amortization schedule", doctypes: ["Loan", "Loan Repayment Schedule"], ledger: "none", note: "Equal installments / equal principal / interest-only / balloon, from the loan's own terms." },
  { id: "underwriting", name: "Underwriting calculator (MAO / NOI / cap / DSCR / cash-on-cash)", doctypes: ["Opportunity", "Item"], ledger: "none", note: "MAO = ARV*0.70 - repairs when not stored; computed values persist to the opportunity." },
  { id: "closing-review", name: "Closing review checklist (job)", doctypes: ["Opportunity"], ledger: "none", note: "Title class, debt position, confidence, offer, close date — run from /api/jobs/run." },
];

export const GET = handler(async () => {
  const data = hooksData as { doctypes: Record<string, { controller: string | null; hooks: Record<string, number>; methods: { method: string; line: number }[] }> };
  // Mirrors submitDocument/cancelDocument in lib/lifecycle.ts exactly.
  // SUBMIT_PATH hooks gate submit/cancel; the rest fire on load/save/delete
  // and are listed separately — they do not block a submit.
  const SUBMIT_PATH = ["validate", "before_save", "before_submit", "on_submit", "before_cancel", "on_cancel"];
  const ON_SUBMIT_COVERED = new Set([
    "Sales Invoice", "Purchase Invoice", "Payment Entry",
    "Loan Disbursement", "Loan Repayment", "Journal Entry",
    "Expense Claim",
    "Quotation", "Sales Order", "CRM Lead", "Loan",
  ]);
  const ON_CANCEL_COVERED = new Set([
    "Sales Invoice", "Purchase Invoice", "Payment Entry",
    "Loan Disbursement", "Loan Repayment", "Journal Entry",
    "Quotation", "Sales Order", "Loan",
  ]);
  const unimplemented: { doctype: string; controller: string | null; hooks: string[]; methods: string[] }[] = [];
  const other: { doctype: string; controller: string | null; hooks: string[] }[] = [];
  for (const [name, r] of Object.entries(data.doctypes)) {
    const hookNames = Object.keys(r.hooks);
    const uncovered = hookNames.filter((h) => {
      if (!SUBMIT_PATH.includes(h)) return false;
      if (["validate", "before_save", "before_submit", "before_cancel"].includes(h)) return false;
      if (h === "on_submit" && ON_SUBMIT_COVERED.has(name)) return false;
      if (h === "on_cancel" && ON_CANCEL_COVERED.has(name)) return false;
      return true;
    });
    const otherHooks = hookNames.filter((h) => !SUBMIT_PATH.includes(h));
    if (uncovered.length > 0 || r.methods.length > 0) {
      unimplemented.push({ doctype: name, controller: r.controller, hooks: uncovered, methods: r.methods.map((m) => m.method) });
    }
    if (otherHooks.length > 0) {
      other.push({ doctype: name, controller: r.controller, hooks: otherHooks });
    }
  }
  return {
    implemented: IMPLEMENTED,
    unimplemented,
    unimplemented_count: unimplemented.length,
    other_hooks: other,
    other_hooks_count: other.length,
  };
});
