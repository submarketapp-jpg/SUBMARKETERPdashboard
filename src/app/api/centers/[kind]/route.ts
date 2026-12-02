// GET /api/centers/:kind?q=&seg=&limit=&offset= — QuickBooks "centers":
// money-bar totals + rows. kind ∈ customers | vendors | invoices | estimates
// | bills | expenses | receipts. All amounts integer cents.
import { handler, parseQuery } from "@/lib/route";

type Q = (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;
const SEGS: Record<string, Record<string, string>> = {
  invoices: {
    overdue: "si.docstatus=1 and si.outstanding_amount>0 and coalesce(si.due_date,si.posting_date) < current_date",
    open: "si.docstatus=1 and si.outstanding_amount>0",
    notdue: "si.docstatus=1 and si.outstanding_amount>0 and coalesce(si.due_date,si.posting_date) >= current_date",
    paid: "si.docstatus=1 and si.outstanding_amount=0",
    draft: "si.docstatus=0",
  },
  bills: {
    overdue: "pi.docstatus=1 and pi.outstanding_amount>0 and coalesce(pi.due_date,pi.posting_date) < current_date",
    open: "pi.docstatus=1 and pi.outstanding_amount>0",
    paid: "pi.docstatus=1 and pi.outstanding_amount=0 and pi.posting_date >= current_date - 30",
    draft: "pi.docstatus=0",
  },
};

export const GET = handler(async (c, t, req, p) => {
  const qp = parseQuery(req);
  const q: Q = async (sql, params = [t]) => (await c.query(sql, params as never[])).rows;
  const like = `%${(qp.get("q") ?? "").trim()}%`;
  const seg = qp.get("seg") ?? "";
  const limit = Math.min(Number(qp.get("limit") ?? 100), 500);
  const offset = Number(qp.get("offset") ?? 0);
  switch (p.kind) {
    case "customers": {
      const [bar] = await q(`select
          (select count(*) from quotation where tenant_id=$1 and docstatus=1 and coalesce(status,'Open') in ('Open','Replied'))::int estimates,
          (select coalesce(sum(grand_total),0) from quotation where tenant_id=$1 and docstatus=1 and coalesce(status,'Open') in ('Open','Replied'))::bigint estimates_amt,
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
          count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date)::int overdue_n,
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0),0)::bigint open,
          count(*) filter (where docstatus=1 and outstanding_amount>0)::int open_n,
          coalesce(sum(grand_total) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30),0)::bigint paid,
          count(*) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30)::int paid_n
        from sales_invoice where tenant_id=$1`);
      const having = seg === "overdue" ? "having coalesce(sum(si.outstanding_amount) filter (where coalesce(si.due_date,si.posting_date) < current_date),0) > 0" : seg === "open" ? "having coalesce(sum(si.outstanding_amount),0) > 0" : "";
      const rows = await q(`select cu.name, cu.customer_name, cu.customer_type, cu.mobile_no, cu.email_id, cu.disabled,
          coalesce(sum(si.outstanding_amount),0)::bigint balance,
          coalesce(sum(si.outstanding_amount) filter (where coalesce(si.due_date,si.posting_date) < current_date),0)::bigint overdue
        from customer cu left join sales_invoice si on si.tenant_id=cu.tenant_id and si.customer=cu.name and si.docstatus=1
        where cu.tenant_id=$1 and (cu.name ilike $2 or cu.customer_name ilike $2 or coalesce(cu.email_id,'') ilike $2)
        group by cu.tenant_id, cu.name ${having} order by cu.customer_name limit ${limit} offset ${offset}`, [t, like]);
      const [{ n }] = await q(`select count(*)::int n from customer where tenant_id=$1`);
      return { bar, rows, total: n };
    }
    case "vendors": {
      const [bar] = await q(`select
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
          count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date)::int overdue_n,
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0),0)::bigint open,
          count(*) filter (where docstatus=1 and outstanding_amount>0)::int open_n,
          coalesce(sum(grand_total) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30),0)::bigint paid,
          count(*) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30)::int paid_n
        from purchase_invoice where tenant_id=$1`);
      const having = seg === "overdue" ? "having coalesce(sum(pi.outstanding_amount) filter (where coalesce(pi.due_date,pi.posting_date) < current_date),0) > 0" : seg === "open" ? "having coalesce(sum(pi.outstanding_amount),0) > 0" : "";
      const rows = await q(`select su.name, su.supplier_name, su.supplier_type, su.mobile_no, su.email_id, su.disabled,
          coalesce(sum(pi.outstanding_amount),0)::bigint balance
        from supplier su left join purchase_invoice pi on pi.tenant_id=su.tenant_id and pi.supplier=su.name and pi.docstatus=1
        where su.tenant_id=$1 and (su.name ilike $2 or su.supplier_name ilike $2 or coalesce(su.email_id,'') ilike $2)
        group by su.tenant_id, su.name ${having} order by su.supplier_name limit ${limit} offset ${offset}`, [t, like]);
      const [{ n }] = await q(`select count(*)::int n from supplier where tenant_id=$1`);
      return { bar, rows, total: n };
    }
    case "invoices": case "receipts": {
      const pos = p.kind === "receipts";
      const [bar] = await q(`select
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
          count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date)::int overdue_n,
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) >= current_date),0)::bigint notdue,
          count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) >= current_date)::int notdue_n,
          coalesce(sum(grand_total) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30),0)::bigint paid,
          count(*) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30)::int paid_n,
          coalesce(sum(grand_total) filter (where docstatus=0),0)::bigint draft, count(*) filter (where docstatus=0)::int draft_n
        from sales_invoice where tenant_id=$1 and coalesce(is_pos,false)=${pos}`);
      const segSql = SEGS.invoices[seg] ? `and ${SEGS.invoices[seg]}` : "";
      const rows = await q(`select si.name, si.posting_date, si.due_date, si.customer, cu.customer_name, si.grand_total, si.outstanding_amount, si.docstatus, si.status, si.is_return
        from sales_invoice si left join customer cu on cu.tenant_id=si.tenant_id and cu.name=si.customer
        where si.tenant_id=$1 and coalesce(si.is_pos,false)=${pos} ${segSql} and (si.name ilike $2 or coalesce(cu.customer_name,si.customer,'') ilike $2)
        order by si.posting_date desc, si.name desc limit ${limit} offset ${offset}`, [t, like]);
      return { bar, rows };
    }
    case "estimates": {
      const [bar] = await q(`select count(*) filter (where docstatus=0)::int draft_n, coalesce(sum(grand_total) filter (where docstatus=0),0)::bigint draft,
          count(*) filter (where docstatus=1 and coalesce(status,'Open') in ('Open','Replied'))::int open_n, coalesce(sum(grand_total) filter (where docstatus=1 and coalesce(status,'Open') in ('Open','Replied')),0)::bigint open,
          count(*) filter (where status='Ordered')::int won_n, coalesce(sum(grand_total) filter (where status='Ordered'),0)::bigint won,
          count(*) filter (where status in ('Lost','Expired'))::int lost_n
        from quotation where tenant_id=$1`);
      const segSql = seg === "draft" ? "and q.docstatus=0" : seg === "open" ? "and q.docstatus=1 and coalesce(q.status,'Open') in ('Open','Replied')" : seg === "won" ? "and q.status='Ordered'" : "";
      const rows = await q(`select q.name, q.transaction_date, q.valid_till, q.party_name, coalesce(q.customer_name, cu.customer_name) customer_name, q.grand_total, q.docstatus, q.status
        from quotation q left join customer cu on cu.tenant_id=q.tenant_id and cu.name=q.party_name
        where q.tenant_id=$1 ${segSql} and (q.name ilike $2 or coalesce(q.customer_name,q.party_name,'') ilike $2) order by q.transaction_date desc, q.name desc limit ${limit} offset ${offset}`, [t, like]);
      return { bar, rows };
    }
    case "bills": case "expenses": {
      const [bar] = await q(`select
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date),0)::bigint overdue,
          count(*) filter (where docstatus=1 and outstanding_amount>0 and coalesce(due_date,posting_date) < current_date)::int overdue_n,
          coalesce(sum(outstanding_amount) filter (where docstatus=1 and outstanding_amount>0),0)::bigint open,
          count(*) filter (where docstatus=1 and outstanding_amount>0)::int open_n,
          coalesce(sum(grand_total) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30),0)::bigint paid,
          count(*) filter (where docstatus=1 and outstanding_amount=0 and posting_date >= current_date-30)::int paid_n,
          coalesce(sum(grand_total) filter (where docstatus=1 and posting_date >= current_date-30),0)::bigint spent_30
        from purchase_invoice where tenant_id=$1`);
      const only = p.kind === "bills" ? "and coalesce(pi.is_paid,false)=false" : "";
      const segSql = SEGS.bills[seg] ? `and ${SEGS.bills[seg]}` : "";
      const type = qp.get("type");
      const typeSql = type === "expense" ? "and pi.is_paid and coalesce(pi.mode_of_payment,'')<>'Check'" : type === "check" ? "and pi.is_paid and pi.mode_of_payment='Check'" : type === "bill" ? "and not coalesce(pi.is_paid,false)" : "";
      const rows = await q(`select pi.name, pi.posting_date, pi.due_date, pi.bill_no, pi.supplier, su.supplier_name, pi.grand_total, pi.outstanding_amount, pi.docstatus, pi.status, pi.is_paid, pi.mode_of_payment,
          (select string_agg(distinct coalesce(i.expense_account,''), ', ') from purchase_invoice_item i where i.tenant_id=pi.tenant_id and i.parent=pi.name) category
        from purchase_invoice pi left join supplier su on su.tenant_id=pi.tenant_id and su.name=pi.supplier
        where pi.tenant_id=$1 ${only} ${segSql} ${typeSql} and (pi.name ilike $2 or coalesce(su.supplier_name,pi.supplier,'') ilike $2 or coalesce(pi.bill_no,'') ilike $2)
        order by pi.posting_date desc, pi.name desc limit ${limit} offset ${offset}`, [t, like]);
      return { bar, rows };
    }
  }
  throw new Error(`Unknown center: ${p.kind}`);
});
