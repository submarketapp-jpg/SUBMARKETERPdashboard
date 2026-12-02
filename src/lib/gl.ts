// lib/gl.ts — native General Ledger posting, Frappe style.
// ERPNext posts every money document through make_gl_entries() into the
// GL Entry table; reports (General Ledger, Trial Balance, P&L, Balance
// Sheet, AR/AP) read GL Entry. This module is that path for this app:
// integer cents, one GL Entry row per (account, party) line, balanced or it
// throws, reversed on cancel (originals flagged is_cancelled, mirrored rows
// inserted — exactly ERPNext's make_reverse_gl_entries).
// When LEDGER_DATABASE_URL is set the external ledger bridge (lib/ledger.ts)
// is used instead; otherwise this is the ledger.
import { PoolClient } from "pg";
import { getChildRows } from "./doc";

export type GLLine = {
  account: string;
  debit: number;
  credit: number;
  party_type?: string | null;
  party?: string | null;
  against_voucher_type?: string | null;
  against_voucher?: string | null;
  cost_center?: string | null;
  remarks?: string | null;
};

type Doc = Record<string, unknown>;

async function companyDefaults(client: PoolClient, tenantId: string, company: string | null): Promise<Record<string, string | null>> {
  let row: Record<string, string | null> | undefined;
  if (company) {
    const { rows } = await client.query(`select * from company where tenant_id = $1 and name = $2`, [tenantId, company]);
    row = rows[0];
  }
  if (!row) {
    const { rows } = await client.query(`select * from company where tenant_id = $1 order by creation limit 1`, [tenantId]);
    row = rows[0];
  }
  if (!row) throw new Error("No Company is set up yet. Finish company setup (Settings → Company) before posting money documents.");
  return row;
}

function need(v: unknown, what: string): string {
  if (!v || typeof v !== "string") throw new Error(`${what} is not set. Set it on the document or as a Company default before submitting.`);
  return v;
}

const n = (v: unknown) => Math.round(Number(v ?? 0)) || 0;

export async function glLinesFor(client: PoolClient, tenantId: string, doctype: string, doc: Doc): Promise<GLLine[]> {
  const name = String(doc.name);
  const co = await companyDefaults(client, tenantId, (doc.company as string) ?? null);
  const cc = (doc.cost_center as string) || co.cost_center || null;
  const lines: GLLine[] = [];
  const remarks = (doc.remarks as string) || `${doctype} ${name}`;

  if (doctype === "Sales Invoice") {
    const customer = need(doc.customer, "Customer");
    const ar = need((doc.debit_to as string) || co.default_receivable_account, "Debit To (Accounts Receivable)");
    const grand = n(doc.grand_total);
    lines.push({ account: ar, debit: grand, credit: 0, party_type: "Customer", party: customer, against_voucher_type: doctype, against_voucher: name, cost_center: null, remarks });
    const items = await getChildRows(client, tenantId, doctype, name, "items");
    for (const it of items) {
      const amt = n(it.net_amount ?? it.amount);
      if (!amt) continue;
      const acct = need((it.income_account as string) || co.default_income_account, `Income Account on line ${Number(it.idx) + 1}`);
      lines.push({ account: acct, debit: 0, credit: amt, cost_center: (it.cost_center as string) || cc, remarks });
    }
    const taxes = await getChildRows(client, tenantId, doctype, name, "taxes");
    for (const t of taxes) {
      const amt = n(t.tax_amount);
      if (!amt) continue;
      lines.push({ account: need(t.account_head, "Tax account head"), debit: 0, credit: amt, cost_center: (t.cost_center as string) || cc, remarks });
    }
    const discount = n(doc.discount_amount);
    if (discount && co.default_discount_account) {
      lines.push({ account: co.default_discount_account, debit: discount, credit: 0, cost_center: cc, remarks });
    }
    if (doc.is_pos) {
      const pays = await getChildRows(client, tenantId, doctype, name, "payments");
      let paid = 0;
      for (const p of pays) {
        const amt = n(p.amount);
        if (!amt) continue;
        paid += amt;
        lines.push({ account: need((p.account as string) || co.default_cash_account, "Payment account"), debit: amt, credit: 0, remarks });
      }
      if (paid === 0) {
        paid = grand;
        lines.push({ account: need(co.default_cash_account, "Company default cash account"), debit: grand, credit: 0, remarks });
      }
      lines.push({ account: ar, debit: 0, credit: paid, party_type: "Customer", party: customer, against_voucher_type: doctype, against_voucher: name, remarks });
    }
  } else if (doctype === "Purchase Invoice") {
    const supplier = need(doc.supplier, "Supplier");
    const ap = need((doc.credit_to as string) || co.default_payable_account, "Credit To (Accounts Payable)");
    const grand = n(doc.grand_total);
    const items = await getChildRows(client, tenantId, doctype, name, "items");
    for (const it of items) {
      const amt = n(it.net_amount ?? it.amount);
      if (!amt) continue;
      const acct = need((it.expense_account as string) || co.default_expense_account, `Expense Account on line ${Number(it.idx) + 1}`);
      lines.push({ account: acct, debit: amt, credit: 0, cost_center: (it.cost_center as string) || cc, remarks });
    }
    const taxes = await getChildRows(client, tenantId, doctype, name, "taxes");
    for (const t of taxes) {
      const amt = n(t.tax_amount);
      if (!amt) continue;
      const deduct = String(t.add_deduct_tax ?? "Add") === "Deduct";
      lines.push({ account: need(t.account_head, "Tax account head"), debit: deduct ? 0 : amt, credit: deduct ? amt : 0, cost_center: cc, remarks });
    }
    lines.push({ account: ap, debit: 0, credit: grand, party_type: "Supplier", party: supplier, against_voucher_type: doctype, against_voucher: name, remarks });
    if (doc.is_paid) {
      const paid = n(doc.paid_amount) || grand;
      const bank = need((doc.cash_bank_account as string) || co.default_cash_account, "Cash/Bank Account");
      lines.push({ account: ap, debit: paid, credit: 0, party_type: "Supplier", party: supplier, against_voucher_type: doctype, against_voucher: name, remarks });
      lines.push({ account: bank, debit: 0, credit: paid, remarks });
    }
  } else if (doctype === "Payment Entry") {
    const t = String(doc.payment_type ?? "");
    const from = need(doc.paid_from, "Account Paid From");
    const to = need(doc.paid_to, "Account Paid To");
    const amt = n(doc.paid_amount) || n(doc.received_amount);
    const partyType = (doc.party_type as string) || null;
    const party = (doc.party as string) || null;
    const refs = await getChildRows(client, tenantId, doctype, name, "references");
    if (t === "Receive") {
      lines.push({ account: to, debit: amt, credit: 0, remarks });
      if (refs.length) {
        let left = amt;
        for (const r of refs) {
          const a = Math.min(n(r.allocated_amount), left);
          if (!a) continue;
          left -= a;
          lines.push({ account: from, debit: 0, credit: a, party_type: partyType, party, against_voucher_type: r.reference_doctype as string, against_voucher: r.reference_name as string, remarks });
        }
        if (left > 0) lines.push({ account: from, debit: 0, credit: left, party_type: partyType, party, remarks });
      } else lines.push({ account: from, debit: 0, credit: amt, party_type: partyType, party, remarks });
    } else if (t === "Pay") {
      if (refs.length) {
        let left = amt;
        for (const r of refs) {
          const a = Math.min(n(r.allocated_amount), left);
          if (!a) continue;
          left -= a;
          lines.push({ account: to, debit: a, credit: 0, party_type: partyType, party, against_voucher_type: r.reference_doctype as string, against_voucher: r.reference_name as string, remarks });
        }
        if (left > 0) lines.push({ account: to, debit: left, credit: 0, party_type: partyType, party, remarks });
      } else lines.push({ account: to, debit: amt, credit: 0, party_type: partyType, party, remarks });
      lines.push({ account: from, debit: 0, credit: amt, remarks });
    } else {
      lines.push({ account: to, debit: amt, credit: 0, remarks });
      lines.push({ account: from, debit: 0, credit: amt, remarks });
    }
  } else if (doctype === "Journal Entry") {
    const accts = await getChildRows(client, tenantId, doctype, name, "accounts");
    for (const a of accts) {
      const d = n(a.debit_in_account_currency ?? a.debit);
      const c = n(a.credit_in_account_currency ?? a.credit);
      if (!a.account || (!d && !c)) continue;
      lines.push({
        account: String(a.account), debit: d, credit: c,
        party_type: (a.party_type as string) || null, party: (a.party as string) || null,
        against_voucher_type: (a.reference_type as string) || null, against_voucher: (a.reference_name as string) || null,
        cost_center: (a.cost_center as string) || cc, remarks: (a.user_remark as string) || remarks,
      });
    }
  } else if (doctype === "Expense Claim") {
    const employee = need(doc.employee, "Employee");
    const rows = await getChildRows(client, tenantId, doctype, name, "expenses");
    let total = 0;
    for (const r of rows) {
      const amt = n(r.sanctioned_amount ?? r.amount);
      if (!amt) continue;
      total += amt;
      lines.push({ account: need((r.default_account as string) || co.default_expense_account, "Expense account"), debit: amt, credit: 0, cost_center: (r.cost_center as string) || cc, remarks });
    }
    lines.push({ account: need((doc.payable_account as string) || co.default_payable_account, "Payable Account"), debit: 0, credit: total, party_type: "Employee", party: employee, against_voucher_type: doctype, against_voucher: name, remarks });
  } else if (doctype === "Loan Disbursement") {
    const amt = n(doc.disbursed_amount);
    const loanAcct = need((doc.loan_account as string) || co.default_receivable_account, "Loan Account");
    const disb = need((doc.disbursement_account as string) || co.default_bank_account || co.default_cash_account, "Disbursement Account");
    lines.push({ account: loanAcct, debit: amt, credit: 0, party_type: (doc.applicant_type as string) || null, party: (doc.applicant as string) || null, against_voucher_type: "Loan", against_voucher: (doc.against_loan as string) || null, remarks });
    lines.push({ account: disb, debit: 0, credit: amt, remarks });
  } else if (doctype === "Loan Repayment") {
    const amt = n(doc.amount_paid);
    const interest = Math.min(n(doc.total_interest_paid ?? doc.interest_payable), amt);
    const principal = amt - interest;
    const pay = need((doc.payment_account as string) || co.default_bank_account || co.default_cash_account, "Payment Account");
    const loanAcct = need((doc.loan_account as string) || co.default_receivable_account, "Loan Account");
    lines.push({ account: pay, debit: amt, credit: 0, remarks });
    if (principal) lines.push({ account: loanAcct, debit: 0, credit: principal, party_type: (doc.applicant_type as string) || null, party: (doc.applicant as string) || null, against_voucher_type: "Loan", against_voucher: (doc.against_loan as string) || null, remarks });
    if (interest) {
      const { rows } = await client.query(`select interest_income_account from loan where tenant_id = $1 and name = $2`, [tenantId, doc.against_loan]);
      lines.push({ account: need((rows[0]?.interest_income_account as string) || co.default_income_account, "Interest Income Account"), debit: 0, credit: interest, remarks });
    }
  } else {
    throw new Error(`No GL mapping for ${doctype}`);
  }

  const dr = lines.reduce((s, l) => s + l.debit, 0);
  const cr = lines.reduce((s, l) => s + l.credit, 0);
  if (lines.length === 0) throw new Error(`${doctype} ${name} has nothing to post (all amounts are zero)`);
  if (dr !== cr) throw new Error(`Debit and Credit not equal for ${doctype} ${name}: debit ${(dr / 100).toFixed(2)} vs credit ${(cr / 100).toFixed(2)}`);
  return lines;
}

async function fiscalYear(client: PoolClient, tenantId: string, date: string): Promise<string | null> {
  const { rows } = await client.query(
    `select name from fiscal_year where tenant_id = $1 and year_start_date <= $2::date and year_end_date >= $2::date limit 1`,
    [tenantId, date]
  );
  return (rows[0]?.name as string) ?? null;
}

export async function makeGLEntries(client: PoolClient, tenantId: string, doctype: string, doc: Doc): Promise<number> {
  const lines = await glLinesFor(client, tenantId, doctype, doc);
  const date = String(doc.posting_date ?? doc.disbursement_date ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const co = await companyDefaults(client, tenantId, (doc.company as string) ?? null);
  const fy = await fiscalYear(client, tenantId, date);
  let i = 0;
  for (const l of lines) {
    i++;
    await client.query(
      `insert into gl_entry (name, tenant_id, docstatus, owner, posting_date, transaction_date, account, party_type, party,
         cost_center, debit, credit, account_currency, debit_in_account_currency, credit_in_account_currency,
         against_voucher_type, against_voucher, voucher_type, voucher_no, remarks, is_opening, is_advance,
         fiscal_year, company, is_cancelled, transaction_currency, debit_in_transaction_currency, credit_in_transaction_currency)
       values ($1,$2,1,'system',$3,$3,$4,$5,$6,$7,$8,$9,$10,$8,$9,$11,$12,$13,$14,$15,'No','No',$16,$17,false,$10,$8,$9)`,
      [
        `GLE-${doctype.replace(/\s+/g, "")}-${doc.name}-${i}-${Date.now().toString(36)}`,
        tenantId, date, l.account, l.party_type ?? null, l.party ?? null, l.cost_center ?? null,
        l.debit, l.credit, (doc.currency as string) || co.default_currency || "USD",
        l.against_voucher_type ?? null, l.against_voucher ?? null, doctype, String(doc.name), l.remarks ?? null,
        fy, (doc.company as string) || co.name,
      ]
    );
  }
  await applyOutstanding(client, tenantId, doctype, doc, 1);
  return lines.length;
}

export async function reverseGLEntries(client: PoolClient, tenantId: string, doctype: string, doc: Doc): Promise<number> {
  const { rows } = await client.query(
    `select * from gl_entry where tenant_id = $1 and voucher_type = $2 and voucher_no = $3 and is_cancelled = false`,
    [tenantId, doctype, String(doc.name)]
  );
  let i = 0;
  for (const r of rows) {
    i++;
    await client.query(
      `insert into gl_entry (name, tenant_id, docstatus, owner, posting_date, transaction_date, account, party_type, party,
         cost_center, debit, credit, account_currency, debit_in_account_currency, credit_in_account_currency,
         against_voucher_type, against_voucher, voucher_type, voucher_no, remarks, is_opening, is_advance,
         fiscal_year, company, is_cancelled)
       values ($1,$2,1,'system',$3,$3,$4,$5,$6,$7,$8,$9,$10,$8,$9,$11,$12,$13,$14,$15,'No','No',$16,$17,true)`,
      [
        `GLE-REV-${String(r.name).slice(4)}-${i}`, tenantId, r.posting_date, r.account, r.party_type, r.party, r.cost_center,
        r.credit, r.debit, r.account_currency, r.against_voucher_type, r.against_voucher, r.voucher_type, r.voucher_no,
        `On cancellation of ${doctype} ${doc.name}`, r.fiscal_year, r.company,
      ]
    );
  }
  await client.query(
    `update gl_entry set is_cancelled = true, modified = now() where tenant_id = $1 and voucher_type = $2 and voucher_no = $3`,
    [tenantId, doctype, String(doc.name)]
  );
  await applyOutstanding(client, tenantId, doctype, doc, -1);
  return rows.length;
}

// Payment Entry / Journal Entry references reduce (or on cancel restore)
// the referenced invoice's outstanding_amount and set its status — what
// ERPNext's update_outstanding_amt + set_status do.
async function applyOutstanding(client: PoolClient, tenantId: string, doctype: string, doc: Doc, sign: 1 | -1) {
  const name = String(doc.name);
  if (doctype === "Payment Entry") {
    const refs = await getChildRows(client, tenantId, doctype, name, "references");
    for (const r of refs) {
      const t = r.reference_doctype === "Sales Invoice" ? "sales_invoice" : r.reference_doctype === "Purchase Invoice" ? "purchase_invoice" : null;
      if (!t) continue;
      await client.query(
        `update ${t} set outstanding_amount = greatest(coalesce(outstanding_amount, grand_total) - $3, 0), modified = now() where tenant_id = $1 and name = $2`,
        [tenantId, r.reference_name, sign * n(r.allocated_amount)]
      );
      await setInvoiceStatus(client, tenantId, t, String(r.reference_name));
    }
  }
  if ((doctype === "Sales Invoice" || doctype === "Purchase Invoice") && sign === 1) {
    const t = doctype === "Sales Invoice" ? "sales_invoice" : "purchase_invoice";
    const paidNow = doctype === "Sales Invoice" ? (doc.is_pos ? n(doc.grand_total) : 0) : doc.is_paid ? n(doc.paid_amount) || n(doc.grand_total) : 0;
    await client.query(`update ${t} set outstanding_amount = greatest(coalesce(grand_total,0) - $3, 0) where tenant_id = $1 and name = $2`, [tenantId, name, paidNow]);
    await setInvoiceStatus(client, tenantId, t, name);
  }
  if ((doctype === "Sales Invoice" || doctype === "Purchase Invoice") && sign === -1) {
    const t = doctype === "Sales Invoice" ? "sales_invoice" : "purchase_invoice";
    await client.query(`update ${t} set status = 'Cancelled' where tenant_id = $1 and name = $2`, [tenantId, name]);
  }
}

export async function setInvoiceStatus(client: PoolClient, tenantId: string, table: string, name: string) {
  await client.query(
    `update ${table} set status = case
        when docstatus = 2 then 'Cancelled'
        when docstatus = 0 then 'Draft'
        when coalesce(outstanding_amount,0) <= 0 then 'Paid'
        when coalesce(outstanding_amount,0) < coalesce(grand_total,0) and due_date < current_date then 'Overdue'
        when coalesce(outstanding_amount,0) < coalesce(grand_total,0) then 'Partly Paid'
        when due_date < current_date then 'Overdue'
        else 'Unpaid' end
      where tenant_id = $1 and name = $2`,
    [tenantId, name]
  );
}
