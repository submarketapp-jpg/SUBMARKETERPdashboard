// GET /api/search?q= — top-rail "Navigate. Find transactions, contacts,
// reports…" Searches the main transaction & contact tables by name/title.
import { handler, parseQuery } from "@/lib/route";
import { REPORTS } from "@/lib/reports";
const TARGETS: { doctype: string; table: string; title: string; extra?: string; kind: string }[] = [
  { doctype: "Customer", table: "customer", title: "customer_name", kind: "Customer" },
  { doctype: "Supplier", table: "supplier", title: "supplier_name", kind: "Vendor" },
  { doctype: "Sales Invoice", table: "sales_invoice", title: "customer", extra: "grand_total", kind: "Invoice" },
  { doctype: "Purchase Invoice", table: "purchase_invoice", title: "supplier", extra: "grand_total", kind: "Bill / Expense" },
  { doctype: "Payment Entry", table: "payment_entry", title: "party", extra: "paid_amount", kind: "Payment" },
  { doctype: "Quotation", table: "quotation", title: "party_name", extra: "grand_total", kind: "Estimate" },
  { doctype: "Item", table: "item", title: "item_name", kind: "Product / Property" },
  { doctype: "CRM Lead", table: "crm_lead", title: "first_name", kind: "Lead" },
  { doctype: "Opportunity", table: "opportunity", title: "party_name", kind: "Deal" },
  { doctype: "Loan", table: "loan", title: "applicant", extra: "loan_amount", kind: "Loan" },
  { doctype: "Employee", table: "employee", title: "employee_name", kind: "Employee" },
  { doctype: "Account", table: "account", title: "account_name", kind: "Account" },
  { doctype: "Project", table: "project", title: "project_name", kind: "Project" },
];
export const GET = handler(async (c, t, req) => {
  const q = (parseQuery(req).get("q") ?? "").trim();
  if (!q) return { results: [] };
  const like = `%${q}%`;
  const results: Record<string, unknown>[] = [];
  for (const x of TARGETS) {
    try {
      const { rows } = await c.query(
        `select name, ${x.title} as title${x.extra ? `, ${x.extra} as amount` : ""} from ${x.table}
          where tenant_id=$1 and (name ilike $2 or ${x.title}::text ilike $2) order by modified desc limit 5`, [t, like]);
      for (const r of rows) results.push({ ...r, doctype: x.doctype, kind: x.kind });
    } catch { /* table absent in this build */ }
  }
  const reports = REPORTS.filter((r) => r.title.toLowerCase().includes(q.toLowerCase())).map((r) => ({ kind: "Report", title: r.title, href: `/app/reports/${r.name}` }));
  return { results: [...results, ...reports] };
});
