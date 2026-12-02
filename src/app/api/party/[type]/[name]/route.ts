// GET /api/party/:type/:name — customer or vendor profile: summary money,
// unified transaction list (invoices, receipts, estimates, payments, credit
// memos, bills, expenses, POs), statement lines, related loans & properties.
import { handler } from "@/lib/route";
export const GET = handler(async (c, t, _req, p) => {
  const type = p.type === "vendor" || p.type === "supplier" ? "Supplier" : "Customer";
  const name = decodeURIComponent(p.name);
  const q = async (sql: string, params: unknown[] = [t, name]) => (await c.query(sql, params as never[])).rows;
  const [doc] = await q(`select * from ${type === "Customer" ? "customer" : "supplier"} where tenant_id=$1 and name=$2`);
  if (!doc) throw new Error(`${type} ${name} not found`);
  let txns: Record<string, unknown>[] = [];
  let summary: Record<string, unknown> = {};
  if (type === "Customer") {
    txns = await q(`
      select 'Sales Invoice' doctype, name, posting_date date, case when is_pos then 'Sales receipt' when is_return then 'Credit memo' else 'Invoice' end type, grand_total amount, outstanding_amount balance, due_date, docstatus, status, remarks memo from sales_invoice where tenant_id=$1 and customer=$2
      union all select 'Quotation', name, transaction_date, 'Estimate', grand_total, null, valid_till, docstatus, status, null from quotation where tenant_id=$1 and party_name=$2
      union all select 'Payment Entry', name, posting_date, 'Payment', -paid_amount, -coalesce(unallocated_amount,0), null, docstatus, status, remarks from payment_entry where tenant_id=$1 and party_type='Customer' and party=$2
      union all select 'Sales Order', name, transaction_date, 'Sales order', grand_total, null, delivery_date, docstatus, status, null from sales_order where tenant_id=$1 and customer=$2
      order by 3 desc, 2 desc limit 500`);
    [summary] = await q(`select coalesce(sum(outstanding_amount) filter (where docstatus=1),0)::bigint open,
        coalesce(sum(outstanding_amount) filter (where docstatus=1 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
        coalesce(sum(grand_total) filter (where docstatus=1 and posting_date >= date_trunc('year', current_date)),0)::bigint sales_ytd
      from sales_invoice where tenant_id=$1 and customer=$2`);
  } else {
    txns = await q(`
      select 'Purchase Invoice' doctype, name, posting_date date, case when is_paid then case when mode_of_payment='Check' then 'Check' else 'Expense' end else 'Bill' end type, grand_total amount, outstanding_amount balance, due_date, docstatus, status, remarks memo from purchase_invoice where tenant_id=$1 and supplier=$2
      union all select 'Purchase Order', name, transaction_date, 'Purchase order', grand_total, null, schedule_date, docstatus, status, null from purchase_order where tenant_id=$1 and supplier=$2
      union all select 'Payment Entry', name, posting_date, 'Bill payment', -paid_amount, null, null, docstatus, status, remarks from payment_entry where tenant_id=$1 and party_type='Supplier' and party=$2
      order by 3 desc, 2 desc limit 500`);
    [summary] = await q(`select coalesce(sum(outstanding_amount) filter (where docstatus=1),0)::bigint open,
        coalesce(sum(outstanding_amount) filter (where docstatus=1 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
        coalesce(sum(grand_total) filter (where docstatus=1 and posting_date >= date_trunc('year', current_date)),0)::bigint spend_ytd
      from purchase_invoice where tenant_id=$1 and supplier=$2`);
  }
  const loans = type === "Customer" ? await q(`select name, loan_product, loan_amount, status, posting_date from loan where tenant_id=$1 and applicant_type='Customer' and applicant=$2 order by posting_date desc`).catch(() => []) : [];
  const apps = type === "Customer" ? await q(`select name, loan_product, loan_amount, status, posting_date from loan_application where tenant_id=$1 and applicant_type='Customer' and applicant=$2 order by posting_date desc`).catch(() => []) : [];
  const ledger = await q(`select posting_date, voucher_type, voucher_no, account, debit, credit, remarks from gl_entry
      where tenant_id=$1 and party_type=$3 and party=$2 and not is_cancelled order by posting_date, creation`, [t, name, type]).catch(() => []);
  return { type, doc, summary, txns, loans, loan_applications: apps, ledger };
});
