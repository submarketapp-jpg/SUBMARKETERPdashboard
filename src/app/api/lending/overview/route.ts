// GET /api/lending/overview — Loan dashboard: portfolio, pipeline,
// delinquency buckets, maturities, collections (Loan, Loan Application,
// Loan Repayment). Money in cents; status values are Frappe Lending's.
import { handler } from "@/lib/route";
export const GET = handler(async (c, t) => {
  const q = async (sql: string) => (await c.query(sql, [t])).rows;
  const live = `docstatus=1 and coalesce(status,'') not in ('Closed','Settled','Written Off','Loan Closure Requested')`;
  const [port] = await q(`select count(*)::int loans,
      coalesce(sum(greatest(coalesce(nullif(disbursed_amount,0), loan_amount) - coalesce(total_principal_paid,0), 0)),0)::bigint outstanding,
      coalesce(sum(loan_amount),0)::bigint committed,
      coalesce(sum(rate_of_interest * loan_amount) / nullif(sum(loan_amount),0), 0)::float8 wavg_rate,
      count(*) filter (where coalesce(days_past_due,0) > 0)::int delinquent,
      coalesce(sum(loan_amount - coalesce(total_principal_paid,0)) filter (where coalesce(days_past_due,0) > 0),0)::bigint delinquent_amt
    from loan where tenant_id=$1 and ${live}`);
  const buckets = await q(`select b, count(*)::int n, coalesce(sum(loan_amount - coalesce(total_principal_paid,0)),0)::bigint amt from (
      select *, case when coalesce(days_past_due,0) = 0 then 'Current' when days_past_due <= 30 then '1–30' when days_past_due <= 60 then '31–60' when days_past_due <= 90 then '61–90' else '90+' end b
      from loan where tenant_id=$1 and ${live}) x group by b`);
  const pipeline = await q(`select case when docstatus=0 then 'Draft' when docstatus=2 then 'Cancelled' else coalesce(nullif(status,''),'Open') end s,
      count(*)::int n, coalesce(sum(loan_amount),0)::bigint amt from loan_application where tenant_id=$1 group by 1`);
  const byProduct = await q(`select coalesce(p.product_name, l.loan_product) product, count(*)::int n, coalesce(sum(l.loan_amount),0)::bigint amt
      from loan l left join loan_product p on p.tenant_id=l.tenant_id and p.name=l.loan_product where l.tenant_id=$1 and l.${live.replace(/docstatus/, "docstatus").replace(/status,/, "l.status,")} group by 1 order by 3 desc`);
  const maturities = await q(`select name, applicant_name, applicant, loan_amount, rate_of_interest, status,
      coalesce((custom_fields->>'maturity_date')::date, (coalesce(repayment_start_date, disbursement_date, posting_date) + (coalesce(repayment_periods,0) || ' months')::interval)::date) maturity
      from loan where tenant_id=$1 and ${live} order by maturity asc nulls last limit 8`);
  const apps = await q(`select name, applicant_name, applicant, loan_product, loan_amount, status, docstatus, posting_date, custom_fields->>'collateral_address' collateral_address,
      (select l.name from loan l where l.tenant_id=la.tenant_id and l.loan_application=la.name and l.docstatus<2 limit 1) loan
      from loan_application la where tenant_id=$1 order by modified desc limit 8`);
  const collections = await q(`select to_char(date_trunc('month', posting_date),'YYYY-MM') m, coalesce(sum(amount_paid),0)::bigint amt,
      coalesce(sum(principal_amount_paid),0)::bigint principal, coalesce(sum(total_interest_paid),0)::bigint interest
      from loan_repayment where tenant_id=$1 and docstatus=1 and posting_date >= date_trunc('month', current_date) - interval '11 months' group by 1 order by 1`);
  return { portfolio: port, buckets, pipeline, byProduct, maturities, apps, collections };
});
