// GET /api/actions — the action registry: every workflow action the API
// exposes, the route that performs it, and the DocTypes it applies to.
// The client renders these as buttons on the matching forms.
import { handler } from "@/lib/route";

const ACTIONS = [
  { id: "submit", method: "POST", path: "/api/doc/{doctype}/{name}/submit", doctypes: ["*submittable"], label: "Submit" },
  { id: "cancel", method: "POST", path: "/api/doc/{doctype}/{name}/cancel", doctypes: ["*submittable"], label: "Cancel" },
  { id: "convert-lead", method: "POST", path: "/api/doc/CRM Lead/{name}/convert", doctypes: ["CRM Lead"], label: "Convert to Deal" },
  { id: "convert-quotation", method: "POST", path: "/api/doc/Quotation/{name}/convert", doctypes: ["Quotation"], label: "Convert to Sales Order" },
  { id: "approve-expense", method: "POST", path: "/api/doc/Expense Claim/{name}/approve", doctypes: ["Expense Claim"], label: "Approve" },
  { id: "reject-expense", method: "POST", path: "/api/doc/Expense Claim/{name}/reject", doctypes: ["Expense Claim"], label: "Reject" },
  { id: "receive-payment", method: "POST", path: "/api/portal/sales/receive-payment", doctypes: ["Sales Invoice"], label: "Receive Payment" },
  { id: "underwrite", method: "GET", path: "/api/underwriting?opportunity={name}", doctypes: ["Opportunity"], label: "Run Underwriting" },
  { id: "loan-schedule", method: "POST", path: "/api/portal/sales/loan-schedule", doctypes: ["Loan"], label: "Build Repayment Schedule" },
  { id: "pos-open", method: "POST", path: "/api/portal/sales/pos-open", doctypes: ["POS Opening Entry"], label: "Open Register" },
  { id: "pos-close", method: "POST", path: "/api/portal/sales/pos-close", doctypes: ["POS Closing Entry"], label: "Close Register" },
];

export const GET = handler(async () => ({ actions: ACTIONS }));
