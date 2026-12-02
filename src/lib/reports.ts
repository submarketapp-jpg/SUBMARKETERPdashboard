// lib/reports.ts — ERPNext's standard financial & operational reports,
// computed from GL Entry and transaction tables. Each report returns
// { title, columns, rows, summary? } so one ReportView renders all of them
// (Frappe query-report contract). Money columns are integer cents.
import { PoolClient } from "pg";

export type Col = { key: string; label: string; type?: "money" | "date" | "int" | "text" | "link" | "percent"; doctype?: string };
export type Report = { name: string; title: string; columns: Col[]; rows: Record<string, unknown>[]; summary?: { label: string; value: number; type?: string }[]; filters?: string[] };

export type ReportFilters = { from?: string; to?: string; company?: string; account?: string; party?: string; party_type?: string; as_of?: string };

const yStart = () => `${new Date().getFullYear()}-01-01`;
const today = () => new Date().toISOString().slice(0, 10);

export const REPORTS: { name: string; title: string; group: string; description: string }[] = [
  { name: "profit-and-loss", title: "Profit and Loss", group: "Business overview", description: "Income, expenses and net income for a period" },
  { name: "balance-sheet", title: "Balance Sheet", group: "Business overview", description: "What you own and owe as of a date" },
  { name: "cash-flow", title: "Cash Flow", group: "Business overview", description: "Money in and out of bank and cash accounts by month" },
  { name: "trial-balance", title: "Trial Balance", group: "For my accountant", description: "Debit and credit balance of every account" },
  { name: "general-ledger", title: "General Ledger", group: "For my accountant", description: "Every posting, by account and date" },
  { name: "journal", title: "Journal", group: "For my accountant", description: "All GL postings grouped by voucher" },
  { name: "accounts-receivable", title: "A/R Aging Summary", group: "Who owes you", description: "Unpaid invoices by customer and age" },
  { name: "customer-balance", title: "Customer Balance Summary", group: "Who owes you", description: "Open balance for each customer" },
  { name: "accounts-payable", title: "A/P Aging Summary", group: "What you owe", description: "Unpaid bills by vendor and age" },
  { name: "vendor-balance", title: "Vendor Balance Summary", group: "What you owe", description: "Open balance for each vendor" },
  { name: "sales-register", title: "Sales by Customer", group: "Sales and customers", description: "Invoices posted in the period" },
  { name: "sales-by-item", title: "Sales by Product/Service", group: "Sales and customers", description: "Quantity and amount per item" },
  { name: "purchase-register", title: "Expenses by Vendor", group: "Expenses and vendors", description: "Bills and expenses posted in the period" },
  { name: "expenses-by-account", title: "Expenses by Category", group: "Expenses and vendors", description: "Expense totals per expense account" },
  { name: "stock-balance", title: "Inventory Valuation Summary", group: "Sales and customers", description: "On-hand quantity and value per item" },
  { name: "loan-portfolio", title: "Loan Portfolio", group: "Lending", description: "Every loan with disbursed, repaid and outstanding" },
  { name: "property-portfolio", title: "Property Portfolio", group: "Real estate", description: "Properties with value, equity and status" },
  { name: "deal-pipeline", title: "Deal Pipeline", group: "Real estate", description: "Opportunities by stage" },
];

async function glBalances(c: PoolClient, t: string, from: string | null, to: string, company?: string) {
  const { rows } = await c.query(
    `select a.name, a.account_name, a.account_number, a.root_type, a.account_type, a.parent_account, a.is_group, a.lft, a.rgt,
            coalesce(sum(g.debit) filter (where ($2::date is null or g.posting_date >= $2::date)),0)::bigint dr,
            coalesce(sum(g.credit) filter (where ($2::date is null or g.posting_date >= $2::date)),0)::bigint cr,
            coalesce(sum(g.debit - g.credit) filter (where $2::date is not null and g.posting_date < $2::date),0)::bigint opening
       from account a
       left join gl_entry g on g.tenant_id = a.tenant_id and g.account = a.name and g.is_cancelled = false and g.posting_date <= $3::date
      where a.tenant_id = $1 and ($4::text is null or a.company = $4)
      group by a.tenant_id, a.name order by a.lft`,
    [t, from, to, company ?? null]
  );
  return rows as { name: string; account_name: string; account_number: string; root_type: string; account_type: string; parent_account: string; is_group: boolean; lft: number; rgt: number; dr: number; cr: number; opening: number }[];
}

function rollup<T extends { name: string; parent_account: string; is_group: boolean }>(rows: T[], val: (r: T) => number) {
  const total: Record<string, number> = {};
  const byName = new Map(rows.map((r) => [r.name, r]));
  for (const r of rows) {
    if (r.is_group) continue;
    let v = val(r);
    if (!v) continue;
    let cur: T | undefined = r;
    while (cur) {
      total[cur.name] = (total[cur.name] ?? 0) + v;
      cur = cur.parent_account ? byName.get(cur.parent_account) : undefined;
    }
    v = 0;
  }
  const depth = (r: T) => {
    let d = 0;
    let cur = r;
    while (cur.parent_account && byName.get(cur.parent_account)) {
      d++;
      cur = byName.get(cur.parent_account)!;
    }
    return d;
  };
  return { total, depth };
}

export async function runReport(c: PoolClient, t: string, name: string, f: ReportFilters): Promise<Report> {
  const from = f.from || yStart();
  const to = f.to || f.as_of || today();
  const meta = REPORTS.find((r) => r.name === name);
  if (!meta) throw new Error(`Report not found: ${name}`);
  const title = meta.title;

  if (name === "profit-and-loss" || name === "balance-sheet" || name === "trial-balance") {
    const bs = name === "balance-sheet";
    const rows = await glBalances(c, t, bs ? null : from, to, f.company);
    if (name === "trial-balance") {
      const out = rows.filter((r) => !r.is_group && (r.dr || r.cr || r.opening)).map((r) => {
        const closing = r.opening + r.dr - r.cr;
        return { account: r.name, root_type: r.root_type, opening_debit: Math.max(r.opening, 0), opening_credit: Math.max(-r.opening, 0), debit: r.dr, credit: r.cr, closing_debit: Math.max(closing, 0), closing_credit: Math.max(-closing, 0) };
      });
      const sum = (k: string) => out.reduce((s, r) => s + Number((r as Record<string, unknown>)[k]), 0);
      return {
        name, title, filters: ["from", "to"],
        columns: [{ key: "account", label: "Account", type: "link", doctype: "Account" }, { key: "opening_debit", label: "Opening (Dr)", type: "money" }, { key: "opening_credit", label: "Opening (Cr)", type: "money" }, { key: "debit", label: "Debit", type: "money" }, { key: "credit", label: "Credit", type: "money" }, { key: "closing_debit", label: "Closing (Dr)", type: "money" }, { key: "closing_credit", label: "Closing (Cr)", type: "money" }],
        rows: [...out, { account: "Total", _bold: true, opening_debit: sum("opening_debit"), opening_credit: sum("opening_credit"), debit: sum("debit"), credit: sum("credit"), closing_debit: sum("closing_debit"), closing_credit: sum("closing_credit") }],
      };
    }
    const roots = bs ? ["Asset", "Liability", "Equity"] : ["Income", "Expense"];
    const sel = rows.filter((r) => roots.includes(r.root_type));
    const sign = (r: (typeof rows)[number]) => (r.root_type === "Asset" || r.root_type === "Expense" ? 1 : -1);
    const { total, depth } = rollup(sel, (r) => sign(r) * (r.dr - r.cr + (bs ? 0 : 0)));
    const out: Record<string, unknown>[] = [];
    for (const r of sel) {
      const v = total[r.name] ?? 0;
      if (!v && !r.is_group) continue;
      if (r.is_group && !v && depth(r) > 0) continue;
      out.push({ account: r.name, label: r.account_name, amount: v, _indent: depth(r), _bold: r.is_group });
    }
    const rootTotal = (rt: string) => sel.filter((r) => r.root_type === rt && !r.parent_account).reduce((s, r) => s + (total[r.name] ?? 0), 0);
    if (bs) {
      // Current-period profit belongs to equity until closed.
      const pl = (await glBalances(c, t, null, to, f.company)).filter((r) => r.root_type === "Income" || r.root_type === "Expense" ? !r.is_group : false)
        .reduce((s, r) => s + (r.root_type === "Income" ? r.cr - r.dr : -(r.dr - r.cr)), 0);
      out.push({ account: "", label: "Net Income (current period)", amount: pl, _indent: 1 });
      const assets = rootTotal("Asset");
      const le = rootTotal("Liability") + rootTotal("Equity") + pl;
      return {
        name, title, filters: ["as_of"],
        columns: [{ key: "label", label: "Account", type: "text" }, { key: "amount", label: `As of ${to}`, type: "money" }],
        rows: out,
        summary: [{ label: "Total Assets", value: assets }, { label: "Total Liabilities & Equity", value: le }, { label: "Difference", value: assets - le }],
      };
    }
    const inc = rootTotal("Income");
    const exp = rootTotal("Expense");
    return {
      name, title, filters: ["from", "to"],
      columns: [{ key: "label", label: "Account", type: "text" }, { key: "amount", label: `${from} – ${to}`, type: "money" }],
      rows: [...out, { label: "Net Income", amount: inc - exp, _bold: true }],
      summary: [{ label: "Income", value: inc }, { label: "Expenses", value: exp }, { label: "Net Income", value: inc - exp }],
    };
  }

  if (name === "general-ledger" || name === "journal") {
    const { rows } = await c.query(
      `select posting_date, account, party_type, party, debit, credit, voucher_type, voucher_no, against_voucher, remarks
         from gl_entry where tenant_id = $1 and is_cancelled = false and posting_date between $2 and $3
          and ($4::text is null or account = $4) and ($5::text is null or party = $5)
        order by ${name === "journal" ? "voucher_no, debit desc" : "account, posting_date, creation"} limit 5000`,
      [t, from, to, f.account ?? null, f.party ?? null]
    );
    let bal = 0;
    let acct = "";
    const out = rows.map((r) => {
      if (r.account !== acct) {
        acct = r.account;
        bal = 0;
      }
      bal += Number(r.debit) - Number(r.credit);
      return { ...r, balance: bal };
    });
    return {
      name, title, filters: ["from", "to", "account", "party"],
      columns: [{ key: "posting_date", label: "Date", type: "date" }, { key: "voucher_type", label: "Transaction type", type: "text" }, { key: "voucher_no", label: "No.", type: "link" }, { key: "party", label: "Name", type: "text" }, { key: "account", label: "Account", type: "link", doctype: "Account" }, { key: "remarks", label: "Memo", type: "text" }, { key: "debit", label: "Debit", type: "money" }, { key: "credit", label: "Credit", type: "money" }, ...(name === "general-ledger" ? [{ key: "balance", label: "Balance", type: "money" as const }] : [])],
      rows: out,
      summary: [{ label: "Total debit", value: out.reduce((s, r) => s + Number(r.debit), 0) }, { label: "Total credit", value: out.reduce((s, r) => s + Number(r.credit), 0) }],
    };
  }

  if (name === "accounts-receivable" || name === "accounts-payable") {
    const ar = name === "accounts-receivable";
    const { rows } = await c.query(
      `select ${ar ? "customer" : "supplier"} party,
         coalesce(sum(outstanding_amount) filter (where coalesce(due_date, posting_date) >= $2::date),0)::bigint current,
         coalesce(sum(outstanding_amount) filter (where $2::date - coalesce(due_date, posting_date) between 1 and 30),0)::bigint d30,
         coalesce(sum(outstanding_amount) filter (where $2::date - coalesce(due_date, posting_date) between 31 and 60),0)::bigint d60,
         coalesce(sum(outstanding_amount) filter (where $2::date - coalesce(due_date, posting_date) between 61 and 90),0)::bigint d90,
         coalesce(sum(outstanding_amount) filter (where $2::date - coalesce(due_date, posting_date) > 90),0)::bigint d91,
         coalesce(sum(outstanding_amount),0)::bigint total
       from ${ar ? "sales_invoice" : "purchase_invoice"} where tenant_id = $1 and docstatus = 1 and outstanding_amount > 0
       group by 1 order by total desc`,
      [t, to]
    );
    const s = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
    return {
      name, title, filters: ["as_of"],
      columns: [{ key: "party", label: ar ? "Customer" : "Vendor", type: "link", doctype: ar ? "Customer" : "Supplier" }, { key: "current", label: "Current", type: "money" }, { key: "d30", label: "1 - 30", type: "money" }, { key: "d60", label: "31 - 60", type: "money" }, { key: "d90", label: "61 - 90", type: "money" }, { key: "d91", label: "91 and over", type: "money" }, { key: "total", label: "Total", type: "money" }],
      rows: [...rows, { party: "TOTAL", _bold: true, current: s("current"), d30: s("d30"), d60: s("d60"), d90: s("d90"), d91: s("d91"), total: s("total") }],
      summary: [{ label: "Total open", value: s("total") }, { label: "Overdue", value: s("total") - s("current") }],
    };
  }

  if (name === "customer-balance" || name === "vendor-balance") {
    const cu = name === "customer-balance";
    const { rows } = await c.query(
      `select ${cu ? "customer" : "supplier"} party, count(*)::int invoices, coalesce(sum(grand_total),0)::bigint billed, coalesce(sum(outstanding_amount),0)::bigint balance
         from ${cu ? "sales_invoice" : "purchase_invoice"} where tenant_id = $1 and docstatus = 1 group by 1 order by balance desc`,
      [t]
    );
    return {
      name, title,
      columns: [{ key: "party", label: cu ? "Customer" : "Vendor", type: "link", doctype: cu ? "Customer" : "Supplier" }, { key: "invoices", label: cu ? "Invoices" : "Bills", type: "int" }, { key: "billed", label: "Total", type: "money" }, { key: "balance", label: "Open balance", type: "money" }],
      rows, summary: [{ label: "Open balance", value: rows.reduce((s, r) => s + Number(r.balance), 0) }],
    };
  }

  if (name === "sales-register" || name === "purchase-register") {
    const s = name === "sales-register";
    const { rows } = await c.query(
      `select name, posting_date, ${s ? "customer" : "supplier"} party, status, net_total, total_taxes_and_charges, grand_total, outstanding_amount
         from ${s ? "sales_invoice" : "purchase_invoice"} where tenant_id = $1 and docstatus = 1 and posting_date between $2 and $3 order by posting_date desc`,
      [t, from, to]
    );
    return {
      name, title, filters: ["from", "to"],
      columns: [{ key: "posting_date", label: "Date", type: "date" }, { key: "name", label: "No.", type: "link", doctype: s ? "Sales Invoice" : "Purchase Invoice" }, { key: "party", label: s ? "Customer" : "Vendor", type: "text" }, { key: "status", label: "Status", type: "text" }, { key: "net_total", label: "Net", type: "money" }, { key: "total_taxes_and_charges", label: "Tax", type: "money" }, { key: "grand_total", label: "Total", type: "money" }, { key: "outstanding_amount", label: "Open balance", type: "money" }],
      rows, summary: [{ label: "Total", value: rows.reduce((a, r) => a + Number(r.grand_total), 0) }, { label: "Open", value: rows.reduce((a, r) => a + Number(r.outstanding_amount), 0) }],
    };
  }

  if (name === "sales-by-item") {
    const { rows } = await c.query(
      `select coalesce(i.item_code, i.item_name) item, sum(i.qty)::numeric qty, sum(i.amount)::bigint amount
         from sales_invoice_item i join sales_invoice s on s.tenant_id = i.tenant_id and s.name = i.parent
        where i.tenant_id = $1 and s.docstatus = 1 and s.posting_date between $2 and $3 group by 1 order by amount desc`,
      [t, from, to]
    );
    return { name, title, filters: ["from", "to"], columns: [{ key: "item", label: "Product/Service", type: "text" }, { key: "qty", label: "Qty", type: "int" }, { key: "amount", label: "Amount", type: "money" }], rows };
  }

  if (name === "expenses-by-account") {
    const { rows } = await c.query(
      `select g.account, sum(g.debit - g.credit)::bigint amount from gl_entry g join account a on a.tenant_id = g.tenant_id and a.name = g.account
        where g.tenant_id = $1 and g.is_cancelled = false and a.root_type = 'Expense' and g.posting_date between $2 and $3 group by 1 order by 2 desc`,
      [t, from, to]
    );
    return { name, title, filters: ["from", "to"], columns: [{ key: "account", label: "Category", type: "link", doctype: "Account" }, { key: "amount", label: "Amount", type: "money" }], rows, summary: [{ label: "Total expenses", value: rows.reduce((a, r) => a + Number(r.amount), 0) }] };
  }

  if (name === "cash-flow") {
    const { rows } = await c.query(
      `select to_char(date_trunc('month', g.posting_date), 'YYYY-MM') as "month",
              sum(g.debit)::bigint money_in, sum(g.credit)::bigint money_out, sum(g.debit - g.credit)::bigint net
         from gl_entry g join account a on a.tenant_id = g.tenant_id and a.name = g.account
        where g.tenant_id = $1 and g.is_cancelled = false and a.account_type in ('Bank','Cash') and g.posting_date between $2 and $3
        group by 1 order by 1`,
      [t, from, to]
    );
    return { name, title, filters: ["from", "to"], columns: [{ key: "month", label: "Month", type: "text" }, { key: "money_in", label: "Money in", type: "money" }, { key: "money_out", label: "Money out", type: "money" }, { key: "net", label: "Net change", type: "money" }], rows };
  }

  if (name === "stock-balance") {
    const { rows } = await c.query(
      `select item_code, warehouse, sum(actual_qty)::numeric qty, sum(stock_value_difference)::bigint value
         from stock_ledger_entry where tenant_id = $1 and coalesce(is_cancelled,false) = false group by 1,2 order by 1`,
      [t]
    ).catch(() => ({ rows: [] as Record<string, unknown>[] }));
    return { name, title, columns: [{ key: "item_code", label: "Item", type: "link", doctype: "Item" }, { key: "warehouse", label: "Warehouse", type: "text" }, { key: "qty", label: "Qty on hand", type: "int" }, { key: "value", label: "Asset value", type: "money" }], rows };
  }

  if (name === "loan-portfolio") {
    const { rows } = await c.query(
      `select name, applicant, loan_product, status, rate_of_interest, loan_amount, coalesce(disbursed_amount,0)::bigint disbursed, coalesce(total_amount_paid,0)::bigint repaid,
              (coalesce(disbursed_amount,0) - coalesce(total_amount_paid,0))::bigint outstanding
         from loan where tenant_id = $1 order by creation desc`,
      [t]
    );
    return { name, title, columns: [{ key: "name", label: "Loan", type: "link", doctype: "Loan" }, { key: "applicant", label: "Borrower", type: "text" }, { key: "loan_product", label: "Product", type: "text" }, { key: "status", label: "Status", type: "text" }, { key: "rate_of_interest", label: "Rate %", type: "percent" }, { key: "loan_amount", label: "Amount", type: "money" }, { key: "disbursed", label: "Disbursed", type: "money" }, { key: "repaid", label: "Repaid", type: "money" }, { key: "outstanding", label: "Outstanding", type: "money" }], rows, summary: [{ label: "Outstanding", value: rows.reduce((a, r) => a + Number(r.outstanding), 0) }] };
  }

  if (name === "property-portfolio") {
    const { rows } = await c.query(
      `select name, item_name, address, city, state, property_type, property_status, list_price_cents, arv_cents, estimated_value_cents, mortgage_balance_cents,
              (coalesce(estimated_value_cents, arv_cents, list_price_cents, 0) - coalesce(mortgage_balance_cents,0))::bigint equity
         from item where tenant_id = $1 and item_type = 'property' order by creation desc`,
      [t]
    );
    return { name, title, columns: [{ key: "name", label: "Property", type: "link", doctype: "Item" }, { key: "address", label: "Address", type: "text" }, { key: "city", label: "City", type: "text" }, { key: "state", label: "State", type: "text" }, { key: "property_type", label: "Type", type: "text" }, { key: "property_status", label: "Status", type: "text" }, { key: "list_price_cents", label: "List price", type: "money" }, { key: "arv_cents", label: "ARV", type: "money" }, { key: "equity", label: "Equity", type: "money" }], rows };
  }

  if (name === "deal-pipeline") {
    const { rows } = await c.query(
      `select coalesce(sales_stage, status, 'Open') stage, count(*)::int deals, coalesce(sum(opportunity_amount),0)::bigint amount from opportunity where tenant_id = $1 group by 1 order by 2 desc`,
      [t]
    );
    return { name, title, columns: [{ key: "stage", label: "Stage", type: "text" }, { key: "deals", label: "Deals", type: "int" }, { key: "amount", label: "Amount", type: "money" }], rows };
  }
  throw new Error(`Report not found: ${name}`);
}
