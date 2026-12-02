// GET /api/overview — every widget on the QuickBooks-style Business overview.
import { handler } from "@/lib/route";
export const GET = handler(async (c, t) => {
  const q = async (sql: string, p: unknown[] = [t]) => (await c.query(sql, p as never[])).rows;
  const y = `${new Date().getFullYear()}-01-01`;
  const [inv] = await q(`select
      coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
      count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date)::int overdue_count,
      coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) >= current_date),0)::bigint not_due,
      count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) >= current_date)::int not_due_count,
      coalesce(sum(grand_total - outstanding_amount) filter (where docstatus=1 and posting_date >= current_date - 30),0)::bigint paid_30,
      count(*) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date - 30)::int paid_30_count,
      coalesce(sum(grand_total) filter (where docstatus=0),0)::bigint draft, count(*) filter (where docstatus=0)::int draft_count
    from sales_invoice where tenant_id=$1`);
  const [deposited] = await q(`select coalesce(sum(g.debit),0)::bigint amt from gl_entry g join account a on a.tenant_id=g.tenant_id and a.name=g.account
     where g.tenant_id=$1 and not g.is_cancelled and a.account_type='Bank' and g.voucher_type in ('Payment Entry','Journal Entry','Sales Invoice') and g.posting_date >= current_date - 30`);
  const banks = await q(`select a.name, a.account_name, a.account_type, coalesce(sum(g.debit-g.credit),0)::bigint balance
     from account a left join gl_entry g on g.tenant_id=a.tenant_id and g.account=a.name and not g.is_cancelled
     where a.tenant_id=$1 and a.is_group=false and a.account_type in ('Bank','Cash') group by a.tenant_id, a.name order by a.lft`);
  const pl = await q(`select a.root_type, to_char(date_trunc('month',g.posting_date),'YYYY-MM') m, sum(g.credit-g.debit)::bigint amt
     from gl_entry g join account a on a.tenant_id=g.tenant_id and a.name=g.account
     where g.tenant_id=$1 and not g.is_cancelled and a.root_type in ('Income','Expense') and g.posting_date >= $2 group by 1,2 order by 2`, [t, y]);
  const expenses = await q(`select a.account_name label, sum(g.debit-g.credit)::bigint amt from gl_entry g join account a on a.tenant_id=g.tenant_id and a.name=g.account
     where g.tenant_id=$1 and not g.is_cancelled and a.root_type='Expense' and g.posting_date >= current_date - 30 group by 1 order by 2 desc limit 6`);
  const cash = await q(`select to_char(date_trunc('month',g.posting_date),'YYYY-MM') m, sum(g.debit)::bigint money_in, sum(g.credit)::bigint money_out
     from gl_entry g join account a on a.tenant_id=g.tenant_id and a.name=g.account
     where g.tenant_id=$1 and not g.is_cancelled and a.account_type in ('Bank','Cash') and g.posting_date >= current_date - 365 group by 1 order by 1`);
  const [bills] = await q(`select coalesce(sum(outstanding_amount) filter (where coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
      coalesce(sum(outstanding_amount),0)::bigint open, count(*) filter (where outstanding_amount>0)::int open_count
     from purchase_invoice where tenant_id=$1 and docstatus=1`);
  const [props] = await q(`select count(*)::int total, count(*) filter (where property_status ilike '%active%' or property_status ilike '%list%')::int active,
      coalesce(sum(coalesce(estimated_value_cents, arv_cents, list_price_cents)),0)::bigint value, coalesce(sum(mortgage_balance_cents),0)::bigint debt
     from item where tenant_id=$1 and item_type='property'`);
  const [loans] = await q(`select count(*)::int total, coalesce(sum(loan_amount),0)::bigint principal,
      coalesce(sum(coalesce(disbursed_amount,0)-coalesce(total_amount_paid,0)),0)::bigint outstanding from loan where tenant_id=$1`);
  const [apps] = await q(`select count(*)::int total, count(*) filter (where status in ('Open','Draft'))::int open from loan_application where tenant_id=$1`);
  const [deals] = await q(`select count(*)::int total, coalesce(sum(opportunity_amount),0)::bigint pipeline from opportunity where tenant_id=$1 and coalesce(status,'Open') not in ('Lost','Closed','Converted')`);
  const [leads] = await q(`select count(*)::int total, count(*) filter (where creation >= now() - interval '30 days')::int new_30 from crm_lead where tenant_id=$1`);
  const tasks = await q(`select name, subject, status, exp_end_date, priority from task where tenant_id=$1 and coalesce(status,'Open') not in ('Completed','Cancelled') order by exp_end_date nulls last limit 6`);
  const recent = await q(`select doctype, name, action, actor, created_at from app_audit where tenant_id=$1 order by created_at desc limit 8`).catch(() => []);
  return { invoices: { ...inv, deposited_30: deposited.amt }, banks, pl, expenses, cash, bills, properties: props, loans, loan_applications: apps, deals, leads, tasks, recent };
});
