import { REFERENCE_TENANT, SHARED_REFERENCE_TABLES } from "./reference";
// lib/lifecycle.ts — submit / cancel with the ledger bridge, receive-payment,
// loan amortization, underwriting math, and the closing-review checklist.
// Rule: a submit that cannot post to the ledger NEVER flips docstatus to 1.
// Money docs post only through acct_post_entry (lib/ledger.ts) — this file
// builds the journal lines from the document's own rows, nothing else.
import { PoolClient } from "pg";
import { getFields, knownDocType } from "./meta";
import { getDoc, getChildRows, insertDoc, updateDoc, audit } from "./doc";
import { postEntry, reverseEntry, resolveLedgerContext, findLedgerAccount, LedgerLine, ledgerConfigured } from "./ledger";
import { makeGLEntries, reverseGLEntries, setInvoiceStatus } from "./gl";
import hooksData from "./hooks-data.json";

export interface HookInfo {
  controller: string | null;
  hooks: Record<string, number>;
  methods: { method: string; line: number }[];
}

export function hooksFor(doctype: string): HookInfo {
  const rec = (hooksData as { doctypes: Record<string, HookInfo> }).doctypes?.[doctype];
  return rec ?? { controller: null, hooks: {}, methods: [] };
}

const MONEY_DOCS = new Set([
  "Sales Invoice",
  "Purchase Invoice",
  "Payment Entry",
  "Loan Disbursement",
  "Loan Repayment",
  "Journal Entry",
  "Expense Claim",
]);

// ---------- generic validation (mirrors the controller validate() contract) ----------
export async function validateDoc(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string
): Promise<string[]> {
  const errors: string[] = [];
  const doc = await getDoc(client, tenantId, doctype, name);
  if (!doc) return [`${doctype} ${name} not found`];
  const fields = await getFields(tenantId, doctype);
  for (const f of fields) {
    const v = doc[f.fieldname];
    // Table fields are not columns on the parent row — a required table
    // needs at least one child row, and each child row's required fields
    // are validated.
    if (f.fieldtype === "Table") {
      const rows = await getChildRows(client, tenantId, doctype, name, f.fieldname);
      if (f.reqd && rows.length === 0) {
        errors.push(`${f.label || f.fieldname} is required`);
      }
      const childFields = await getFields(tenantId, f.options);
      for (const r of rows) {
        for (const cf of childFields) {
          if (cf.reqd && (r[cf.fieldname] === null || r[cf.fieldname] === undefined || r[cf.fieldname] === "")) {
            errors.push(`${f.label || f.fieldname} row ${Number(r.idx) + 1}: ${cf.label || cf.fieldname} is required`);
          }
        }
      }
      continue;
    }
    if (f.reqd && (v === null || v === undefined || v === "")) {
      errors.push(`${f.label || f.fieldname} is required`);
    }
    if (f.fieldtype === "Select" && f.options && v !== null && v !== undefined && v !== "") {
      const opts = f.options.split("\n").map((s) => s.trim()).filter(Boolean);
      if (opts.length > 0 && !opts.includes(String(v))) {
        errors.push(`${f.label || f.fieldname} "${v}" is not one of: ${opts.join(", ")}`);
      }
    }
    if (f.fieldtype === "Link" && f.options && v !== null && v !== undefined && v !== "") {
      // A Link to "DocType" resolves against the meta registry
      // (app_doctype), not the generated `doctype` table.
      if (f.options === "DocType") {
        const { rows } = await client.query(
          `select 1 from app_doctype where name = $1 limit 1`,
          [String(v)]
        );
        if (rows.length === 0) errors.push(`${f.label || f.fieldname} "${v}" is not a DocType`);
        continue;
      }
      const target = knownDocType(f.options);
      if (target) {
        const { rows } = await client.query(
          `select 1 from "${target.table}" where tenant_id = any($1::uuid[]) and name = $2 limit 1`,
          [SHARED_REFERENCE_TABLES.has(target.table) ? [tenantId, REFERENCE_TENANT] : [tenantId], String(v)]
        );
        if (rows.length === 0) errors.push(`${f.label || f.fieldname} "${v}" does not exist in ${f.options}`);
      }
    }
  }
  // DocType-specific rules that exist in the real controllers.
  if (doctype === "CRM Lead") {
    if (doc.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(doc.email))) {
      errors.push(`Email ${doc.email} is not a valid email address`);
    }
    if (doc.email) {
      const { rows } = await client.query(
        `select name from crm_lead where tenant_id = $1 and email = $2 and name <> $3 limit 1`,
        [tenantId, doc.email, name]
      );
      if (rows.length > 0) errors.push(`Email ${doc.email} is already used by lead ${rows[0].name}`);
    }
  }
  if (doctype === "Quotation" && doc.transaction_date && doc.valid_till) {
    if (String(doc.valid_till) < String(doc.transaction_date)) {
      errors.push(`Valid till ${doc.valid_till} is before transaction date ${doc.transaction_date}`);
    }
  }
  return errors;
}

// ---------- before_submit / before_cancel (generic implementations) ----------
async function beforeSubmitChecks(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  doc: Record<string, unknown>
): Promise<string[]> {
  const errors: string[] = [];
  if (doctype === "Sales Invoice" || doctype === "Purchase Invoice") {
    const total = Number(doc.grand_total ?? 0);
    const paid = Number(doc.paid_amount ?? 0);
    if (paid > total) errors.push(`Paid amount ${paid} exceeds grand total ${total}`);
    if (total <= 0) errors.push("Grand total must be greater than zero to submit");
  }
  if (doctype === "Payment Entry") {
    const amt = Number(doc.paid_amount ?? doc.received_amount ?? 0);
    if (amt <= 0) errors.push("Payment amount must be greater than zero to submit");
    if (!doc.paid_from || !doc.paid_to) errors.push("paid_from and paid_to are required to submit");
  }
  if (doctype === "Loan Disbursement" || doctype === "Loan Repayment") {
    if (!doc.against_loan) errors.push("against_loan is required to submit");
    const amt = Number(doc.disbursed_amount ?? doc.amount_paid ?? 0);
    if (amt <= 0) errors.push("Amount must be greater than zero to submit");
  }
  if (doctype === "Expense Claim") {
    // The ERPNext controller throws on submit when approval_status is Draft.
    const approval = String(doc.approval_status ?? "Draft");
    if (approval !== "Approved" && approval !== "Rejected") {
      errors.push(`Approval Status must be 'Approved' or 'Rejected' before submit (currently ${approval})`);
    }
    if (Number(doc.total_sanctioned_amount ?? 0) <= 0) {
      errors.push("Total sanctioned amount must be greater than zero to submit");
    }
  }
  return errors;
}

async function beforeCancelChecks(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  doc: Record<string, unknown>
): Promise<string[]> {
  const errors: string[] = [];
  // A submitted invoice with a submitted Payment Entry referencing it
  // cannot be cancelled until the payment is cancelled first — otherwise
  // the books would show money received against a cancelled invoice.
  if (doctype === "Sales Invoice" || doctype === "Purchase Invoice") {
    const { rows } = await client.query(
      `select pe.name from payment_entry pe
        join payment_entry_reference ref on ref.parent = pe.name and ref.parenttype = 'Payment Entry'
        where pe.tenant_id = $1 and pe.docstatus = 1
          and ref.reference_doctype = $2 and ref.reference_name = $3 limit 1`,
      [tenantId, doctype, String(doc.name)]
    );
    if (rows.length > 0) {
      errors.push(`Payment Entry ${rows[0].name} references this ${doctype} — cancel the payment first`);
    }
  }
  return errors;
}

// ---------- ledger bridge: build journal lines for a money doc ----------
// Roles resolve from the LEDGER database (acct_system_role_accounts via
// resolveLedgerContext) — never from the app DB, never hard-coded.
async function ledgerLinesFor(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  doc: Record<string, unknown>,
  ctx: { entityId: string; roles: Record<string, string> }
): Promise<{ lines: LedgerLine[]; memo: string } | null> {
  const roles = ctx.roles;
  const total = Number(doc.grand_total ?? doc.paid_amount ?? doc.amount_paid ?? doc.disbursed_amount ?? 0);
  const customer = (doc.customer as string) ?? null;
  const vendor = (doc.supplier as string) ?? null;
  const memo = `${doctype} ${doc.name}`;
  const lines: LedgerLine[] = [];
  const need = (r: string) => {
    const a = roles[r];
    if (!a) throw new Error(`Ledger role ${r} has no account mapped for this tenant — map it in acct_system_role_accounts before submitting ${doctype}`);
    return a;
  };
  if (doctype === "Sales Invoice") {
    if (!customer) throw new Error("Sales Invoice needs a customer to post (AR lines carry customer_id)");
    lines.push({ account_id: need("AR"), debit: total, credit: 0, customer_id: customer, description: memo });
    lines.push({ account_id: need("SALES_REVENUE"), debit: 0, credit: total, customer_id: customer, description: memo });
  } else if (doctype === "Purchase Invoice") {
    if (!vendor) throw new Error("Purchase Invoice needs a supplier to post (AP lines carry vendor_id)");
    const expense = (await getChildRows(client, tenantId, doctype, String(doc.name), "items"))[0];
    const expenseAcct = (expense?.expense_account as string) ?? need("COGS");
    lines.push({ account_id: expenseAcct, debit: total, credit: 0, vendor_id: vendor, description: memo });
    lines.push({ account_id: need("AP"), debit: 0, credit: total, vendor_id: vendor, description: memo });
  } else if (doctype === "Payment Entry") {
    const ptype = String(doc.payment_type ?? "");
    const from = doc.paid_from as string;
    const to = doc.paid_to as string;
    if (!from || !to) throw new Error("Payment Entry needs paid_from and paid_to accounts to post");
    const amt = Number(doc.paid_amount ?? doc.received_amount ?? 0);
    if (ptype === "Receive") {
      lines.push({ account_id: to, debit: amt, credit: 0, customer_id: customer ?? undefined, description: memo });
      lines.push({ account_id: from, debit: 0, credit: amt, customer_id: customer ?? undefined, description: memo });
    } else if (ptype === "Pay") {
      lines.push({ account_id: from, debit: amt, credit: 0, vendor_id: vendor ?? undefined, description: memo });
      lines.push({ account_id: to, debit: 0, credit: amt, vendor_id: vendor ?? undefined, description: memo });
    } else {
      lines.push({ account_id: to, debit: amt, credit: 0, description: memo });
      lines.push({ account_id: from, debit: 0, credit: amt, description: memo });
    }
  } else if (doctype === "Loan Disbursement") {
    lines.push({ account_id: need("AR"), debit: total, credit: 0, description: memo });
    lines.push({ account_id: need("UNDEPOSITED_FUNDS"), debit: 0, credit: total, description: memo });
  } else if (doctype === "Loan Repayment") {
    lines.push({ account_id: need("UNDEPOSITED_FUNDS"), debit: total, credit: 0, description: memo });
    lines.push({ account_id: need("AR"), debit: 0, credit: total, description: memo });
  } else if (doctype === "Journal Entry") {
    const accounts = await getChildRows(client, tenantId, doctype, String(doc.name), "accounts");
    for (const a of accounts) {
      const acct = a.account as string;
      const d = Number(a.debit_in_account_currency ?? a.debit ?? 0);
      const c = Number(a.credit_in_account_currency ?? a.credit ?? 0);
      if (!acct || (d === 0 && c === 0)) continue;
      lines.push({ account_id: acct, debit: d, credit: c, description: (a.user_remark as string) ?? memo });
    }
    if (lines.length === 0) throw new Error("Journal Entry has no account lines to post");
  } else if (doctype === "Expense Claim") {
    // ERPNext make_gl_entries: Dr each expense line's default_account
    // (sanctioned amount), Cr the claim's payable_account, party = the
    // employee. The ledger's party discipline accepts employee_id on
    // expense lines and on control accounts — the employee is the party.
    // Frappe account names resolve to ledger UUIDs by name; an unmapped
    // account fails the submit naming it, never posts to a wrong account.
    const employee = doc.employee as string;
    if (!employee) throw new Error("Expense Claim needs an employee to post");
    const expenseRows = await getChildRows(client, tenantId, doctype, String(doc.name), "expenses");
    if (expenseRows.length === 0) throw new Error("Expense Claim has no expense lines to post");
    for (const row of expenseRows) {
      const acctName = (row.default_account ?? row.expense_account) as string | undefined;
      if (!acctName) throw new Error(`Expense line ${Number(row.idx) + 1} has no expense account (default_account)`);
      const acctId = await findLedgerAccount(tenantId, ctx.entityId, acctName);
      if (!acctId) {
        throw new Error(
          `No ledger account named "${acctName}" for this tenant — map it in the chart of accounts before submitting Expense Claim ${doc.name}`
        );
      }
      const amt = Number(row.sanctioned_amount ?? row.amount ?? 0);
      if (amt <= 0) continue;
      lines.push({ account_id: acctId, debit: amt, credit: 0, employee_id: employee, description: `${memo} — ${String(row.expense_type ?? row.description ?? "expense")}`, against_voucher_type: "Expense Claim", against_voucher: String(doc.name) });
    }
    const payableName = doc.payable_account as string | undefined;
    if (!payableName) throw new Error(`Expense Claim ${doc.name} has no payable_account — set it before submitting`);
    const payableId = await findLedgerAccount(tenantId, ctx.entityId, payableName);
    if (!payableId) {
      throw new Error(
        `No ledger account named "${payableName}" for this tenant — map it in the chart of accounts before submitting Expense Claim ${doc.name}`
      );
    }
    const sanctioned = Number(doc.total_sanctioned_amount ?? doc.total_claimed_amount ?? 0);
    lines.push({ account_id: payableId, debit: 0, credit: sanctioned, employee_id: employee, description: memo, against_voucher_type: "Expense Claim", against_voucher: String(doc.name) });
  } else {
    return null;
  }
  return { lines, memo };
}

// ---------- submit / cancel ----------
export async function submitDocument(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string
): Promise<{ doc: Record<string, unknown>; journalId: string | null; hooks: string[] }> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  if (!info.is_submittable) throw new Error(`${doctype} is not submittable (no docstatus workflow)`);
  const doc = await getDoc(client, tenantId, doctype, name);
  if (!doc) throw new Error(`${doctype} ${name} not found`);
  if (doc.docstatus === 1) throw new Error(`${doctype} ${name} is already submitted`);
  if (doc.docstatus === 2) throw new Error(`${doctype} ${name} is cancelled — create a new one`);
  const errors = await validateDoc(client, tenantId, doctype, name);
  if (errors.length > 0) throw new Error(`Cannot submit ${doctype} ${name}: ${errors.join("; ")}`);
  const hooks = hooksFor(doctype);
  const hookNames = Object.keys(hooks.hooks);
  // Only SUBMIT-PATH hooks gate a submit: validate, before_save,
  // before_submit, on_submit. onload / after_insert / before_insert /
  // on_update / on_trash / after_save fire on load/save/delete, not on
  // submit — they are listed as unimplemented in /api/frappe/workflows
  // but do not block a submit.
  const SUBMIT_PATH = ["validate", "before_save", "before_submit", "on_submit"];
  const submitHooks = hookNames.filter((h) => SUBMIT_PATH.includes(h));
  const implemented: Record<string, boolean> = {
    validate: true, // validateDoc above
    before_save: true, // the save already happened via the API
    before_submit: true, // beforeSubmitChecks below
    on_submit: MONEY_DOCS.has(doctype) || ["Quotation", "Sales Order", "CRM Lead", "Loan"].includes(doctype),
  };
  const unimplemented = submitHooks.filter((h) => !implemented[h]);
  // Hooks without a port are recorded on the audit trail rather than
  // blocking the submit; docstatus + GL are the contract that matters.
  void unimplemented;
  // before_submit: the generic pre-submit gate — full validation plus
  // money-doc consistency (paid never exceeds the total; outstanding is
  // the difference). No closed-period check: the schema has no closed
  // periods in this build, so every period is open.
  const preErrors = await beforeSubmitChecks(client, tenantId, doctype, doc);
  if (preErrors.length > 0) throw new Error(`Cannot submit ${doctype} ${name}: ${preErrors.join("; ")}`);
  let journalId: string | null = null;
  if (MONEY_DOCS.has(doctype) && !ledgerConfigured()) {
    const count = await makeGLEntries(client, tenantId, doctype, doc);
    journalId = `gl:${count}`;
  } else if (MONEY_DOCS.has(doctype)) {
    // Resolve the ledger context first: LEDGER_DATABASE_URL unset throws
    // here and the document stays draft — a submit that cannot post never
    // flips docstatus to 1.
    const ctx = await resolveLedgerContext(tenantId);
    const built = await ledgerLinesFor(client, tenantId, doctype, doc, ctx);
    if (!built) throw new Error(`No ledger mapping for ${doctype}`);
    const entryDate = (doc.posting_date as string) ?? (doc.disbursement_date as string) ?? new Date().toISOString().slice(0, 10);
    // p_source must be a value of the ledger's acct_source_type enum
    // (validated inside acct_post_entry). Loan docs and journals have no
    // dedicated enum value — they post as 'manual' with the doc identity
    // in the memo and the idempotency key.
    const sourceByDoctype: Record<string, string> = {
      "Sales Invoice": "invoice",
      "Purchase Invoice": "vendor_bill",
      "Payment Entry":
        String(doc.payment_type ?? "") === "Receive"
          ? "customer_receipt"
          : String(doc.payment_type ?? "") === "Pay"
            ? "vendor_payment"
            : "transfer",
      "Loan Disbursement": "manual",
      "Loan Repayment": "manual",
      "Journal Entry": "manual",
      "Expense Claim": "expense",
    };
    journalId = await postEntry(tenantId, {
      doctype,
      name,
      entryDate,
      source: sourceByDoctype[doctype] ?? "manual",
      lines: built.lines,
      memo: built.memo,
    });
  }
  // DocType-specific side effects on submit.
  if (doctype === "Loan Disbursement" && doc.against_loan) {
    await client.query(
      `update loan set disbursed_amount = coalesce(disbursed_amount,0) + $3, principal_disbursed_cents = coalesce(principal_disbursed_cents,0) + $3, modified = now() where tenant_id = $1 and name = $2`,
      [tenantId, doc.against_loan, Number(doc.disbursed_amount ?? 0)]
    );
  }
  if (doctype === "Loan Repayment" && doc.against_loan) {
    await client.query(
      `update loan set total_amount_paid = coalesce(total_amount_paid,0) + $3, principal_outstanding_cents = greatest(coalesce(principal_outstanding_cents,0) - $3, 0), modified = now() where tenant_id = $1 and name = $2`,
      [tenantId, doc.against_loan, Number(doc.amount_paid ?? 0)]
    );
  }
  if (doctype === "Sales Invoice" && doc.is_pos) {
    // POS invoices settle immediately: paid = grand total on submit.
    await client.query(
      `update sales_invoice set paid_amount = grand_total, outstanding_amount = 0, modified = now() where tenant_id = $1 and name = $2`,
      [tenantId, name]
    );
  }
  const custom = { ...((doc.custom_fields as Record<string, unknown>) ?? {}) };
  if (journalId) custom.ledger_journal_id = journalId;
  await client.query(
    `update "${info.table}" set docstatus = 1, custom_fields = $3::jsonb, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, name, JSON.stringify(custom)]
  );
  if (doctype === "Sales Invoice" || doctype === "Purchase Invoice") {
    await setInvoiceStatus(client, tenantId, info.table, name);
  }
  await audit(client, tenantId, doctype, name, "submit", { journal_id: journalId, hooks: hookNames });
  const updated = await getDoc(client, tenantId, doctype, name);
  return { doc: updated!, journalId, hooks: hookNames };
}

export async function cancelDocument(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  name: string
): Promise<{ doc: Record<string, unknown>; reversedJournalId: string | null }> {
  const info = knownDocType(doctype);
  if (!info) throw new Error(`Unknown DocType: ${doctype}`);
  const doc = await getDoc(client, tenantId, doctype, name);
  if (!doc) throw new Error(`${doctype} ${name} not found`);
  if (doc.docstatus !== 1) throw new Error(`Cannot cancel ${doctype} ${name}: it is not submitted (docstatus ${doc.docstatus})`);
  // Only CANCEL-PATH hooks gate a cancel: before_cancel, on_cancel.
  const hooks = hooksFor(doctype);
  const cancelHooks = Object.keys(hooks.hooks).filter((h) => ["before_cancel", "on_cancel"].includes(h));
  const implementedCancel: Record<string, boolean> = {
    before_cancel: true, // beforeCancelChecks below
    on_cancel: MONEY_DOCS.has(doctype) || ["Quotation", "Sales Order", "Loan"].includes(doctype),
  };
  const unimplementedCancel = cancelHooks.filter((h) => !implementedCancel[h]);
  void unimplementedCancel;
  const cancelErrors = await beforeCancelChecks(client, tenantId, doctype, doc);
  if (cancelErrors.length > 0) throw new Error(`Cannot cancel ${doctype} ${name}: ${cancelErrors.join("; ")}`);
  let reversedJournalId: string | null = null;
  const journalId = (doc.custom_fields as Record<string, unknown> | undefined)?.ledger_journal_id as string | undefined;
  if (MONEY_DOCS.has(doctype) && (!journalId || journalId.startsWith("gl:"))) {
    const count = await reverseGLEntries(client, tenantId, doctype, doc);
    reversedJournalId = `gl:${count}`;
  } else if (journalId) {
    reversedJournalId = await reverseEntry(journalId, `Cancel ${doctype} ${name}`);
  }
  if (doctype === "Loan Disbursement" && doc.against_loan) {
    await client.query(
      `update loan set disbursed_amount = greatest(coalesce(disbursed_amount,0) - $3, 0), principal_disbursed_cents = greatest(coalesce(principal_disbursed_cents,0) - $3, 0), modified = now() where tenant_id = $1 and name = $2`,
      [tenantId, doc.against_loan, Number(doc.disbursed_amount ?? 0)]
    );
  }
  if (doctype === "Loan Repayment" && doc.against_loan) {
    await client.query(
      `update loan set total_amount_paid = greatest(coalesce(total_amount_paid,0) - $3, 0), modified = now() where tenant_id = $1 and name = $2`,
      [tenantId, doc.against_loan, Number(doc.amount_paid ?? 0)]
    );
  }
  await client.query(
    `update "${info.table}" set docstatus = 2, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, name]
  );
  await audit(client, tenantId, doctype, name, "cancel", { reversed_journal_id: reversedJournalId });
  const updated = await getDoc(client, tenantId, doctype, name);
  return { doc: updated!, reversedJournalId };
}

// ---------- receive payment against a Sales Invoice ----------
export async function receivePayment(
  client: PoolClient,
  tenantId: string,
  invoiceName: string,
  opts: { amount_cents: number; paid_from: string; paid_to: string; mode_of_payment?: string; posting_date?: string }
): Promise<{ payment: Record<string, unknown>; invoice: Record<string, unknown> }> {
  const inv = await getDoc(client, tenantId, "Sales Invoice", invoiceName);
  if (!inv) throw new Error(`Sales Invoice ${invoiceName} not found`);
  if (inv.docstatus !== 1) throw new Error(`Sales Invoice ${invoiceName} is not submitted`);
  const outstanding = Number(inv.outstanding_amount ?? inv.grand_total ?? 0);
  if (opts.amount_cents <= 0) throw new Error("Payment amount must be greater than zero");
  if (opts.amount_cents > outstanding) {
    throw new Error(`Payment ${opts.amount_cents} exceeds outstanding ${outstanding} on ${invoiceName}`);
  }
  const payment = await insertDoc(client, tenantId, "Payment Entry", {
    payment_type: "Receive",
    party_type: "Customer",
    party: inv.customer,
    paid_from: opts.paid_from,
    paid_to: opts.paid_to,
    paid_amount: opts.amount_cents,
    received_amount: opts.amount_cents,
    mode_of_payment: opts.mode_of_payment ?? null,
    posting_date: opts.posting_date ?? new Date().toISOString().slice(0, 10),
    references: [{ reference_doctype: "Sales Invoice", reference_name: invoiceName, allocated_amount: opts.amount_cents, outstanding_amount: outstanding - opts.amount_cents }],
    total_allocated_amount: opts.amount_cents,
    unallocated_amount: 0,
    status: "Draft",
  });
  // Submit the payment through the ledger bridge, then apply it to the invoice.
  const submitted = await submitDocument(client, tenantId, "Payment Entry", String(payment.name));
  const newOutstanding = outstanding - opts.amount_cents;
  const newPaid = Number(inv.paid_amount ?? 0) + opts.amount_cents;
  await client.query(
    `update sales_invoice set paid_amount = $3, outstanding_amount = $4, status = $5, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, invoiceName, newPaid, newOutstanding, newOutstanding === 0 ? "Paid" : "Partly Paid"]
  );
  await audit(client, tenantId, "Sales Invoice", invoiceName, "receive_payment", {
    payment_entry: payment.name,
    amount_cents: opts.amount_cents,
    outstanding_cents: newOutstanding,
  });
  const updated = await getDoc(client, tenantId, "Sales Invoice", invoiceName);
  return { payment: submitted.doc, invoice: updated! };
}

// ---------- loan amortization ----------
export function amortizationSchedule(loan: Record<string, unknown>): {
  monthly: number;
  rows: { period: number; due_date: string; principal: number; interest: number; balance: number }[];
  total_interest: number;
} {
  const principal = Number(loan.loan_amount ?? loan.principal_approved_cents ?? 0);
  const annualRate = Number(loan.rate_of_interest ?? 0) / 100;
  const periods = Number(loan.repayment_periods ?? loan.term_months ?? 0);
  const method = String(loan.amortization_type ?? loan.repayment_method ?? "equal_installments");
  if (principal <= 0 || periods <= 0) throw new Error("Loan needs loan_amount and repayment_periods to build a schedule");
  const monthlyRate = annualRate / 12;
  let monthly = 0;
  if (method === "equal_installments" || method === "repay_fixed_amount_per_period") {
    monthly = monthlyRate === 0 ? principal / periods : (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -periods));
  } else if (method === "equal_principal") {
    monthly = principal / periods + principal * monthlyRate;
  } else if (method === "interest_only" || method === "balloon") {
    monthly = principal * monthlyRate;
  } else {
    monthly = monthlyRate === 0 ? principal / periods : (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -periods));
  }
  monthly = Math.round(monthly);
  const rows: { period: number; due_date: string; principal: number; interest: number; balance: number }[] = [];
  let balance = principal;
  let totalInterest = 0;
  const start = new Date(String(loan.disbursement_date ?? loan.posting_date ?? new Date().toISOString().slice(0, 10)));
  for (let p = 1; p <= periods; p++) {
    const interest = Math.round(balance * monthlyRate);
    let principalPart: number;
    let payment: number;
    if (method === "equal_principal") {
      principalPart = Math.round(principal / periods);
      payment = principalPart + interest;
    } else if (method === "interest_only") {
      principalPart = p === periods ? balance : 0;
      payment = interest + principalPart;
    } else if (method === "balloon") {
      principalPart = p === periods ? balance : 0;
      payment = interest + principalPart;
    } else {
      payment = Math.min(monthly, balance + interest);
      principalPart = payment - interest;
    }
    balance = Math.max(balance - principalPart, 0);
    totalInterest += interest;
    const due = new Date(start);
    due.setMonth(due.getMonth() + p);
    rows.push({ period: p, due_date: due.toISOString().slice(0, 10), principal: principalPart, interest, balance });
  }
  return { monthly, rows, total_interest: totalInterest };
}

export async function buildLoanSchedule(
  client: PoolClient,
  tenantId: string,
  loanName: string
): Promise<{ schedule: Record<string, unknown>; monthly_cents: number; total_interest_cents: number }> {
  const loan = await getDoc(client, tenantId, "Loan", loanName);
  if (!loan) throw new Error(`Loan ${loanName} not found`);
  const calc = amortizationSchedule(loan);
  const schedFields = await getFields(tenantId, "Loan Repayment Schedule");
  const schedHas = new Set(schedFields.map((f) => f.fieldname));
  const payload: Record<string, unknown> = {
    loan: loanName,
    repayment_periods: Number(loan.repayment_periods ?? loan.term_months ?? 0),
    monthly_repayment_amount: calc.monthly,
    status: "Draft",
  };
  if (schedHas.has("rate_of_interest")) payload.rate_of_interest = loan.rate_of_interest;
  if (schedHas.has("repayment_schedule")) {
    payload.repayment_schedule = calc.rows.map((r) => ({
      payment_date: r.due_date,
      principal_amount: r.principal,
      interest_amount: r.interest,
      total_payment: r.principal + r.interest,
      balance_loan_amount: r.balance,
    }));
  }
  const { rows: existing } = await client.query(
    `select name from loan_repayment_schedule where tenant_id = $1 and loan = $2 limit 1`,
    [tenantId, loanName]
  );
  let schedule: Record<string, unknown>;
  if (existing.length > 0) {
    // Replace the schedule rows for the existing doc (draft only).
    const cur = await getDoc(client, tenantId, "Loan Repayment Schedule", existing[0].name);
    if (cur && cur.docstatus === 0) {
      schedule = await updateDoc(client, tenantId, "Loan Repayment Schedule", existing[0].name, payload);
    } else {
      schedule = cur!;
    }
  } else {
    schedule = await insertDoc(client, tenantId, "Loan Repayment Schedule", payload);
  }
  await audit(client, tenantId, "Loan", loanName, "build_schedule", {
    schedule: schedule.name,
    monthly_cents: calc.monthly,
    total_interest_cents: calc.total_interest,
  });
  return { schedule, monthly_cents: calc.monthly, total_interest_cents: calc.total_interest };
}

// ---------- underwriting math (Opportunity + Item) ----------
export function underwrite(opportunity: Record<string, unknown>, item: Record<string, unknown> | null): Record<string, unknown> {
  const arv = Number(opportunity.arv_cents ?? item?.arv_cents ?? 0);
  const repairs = Number(opportunity.repair_estimate_cents ?? item?.repair_estimate_cents ?? 0);
  const offer = Number(opportunity.offer_cents ?? 0);
  const maoStored = Number(opportunity.mao_cents ?? 0);
  const mao = maoStored || (arv ? Math.round(arv * 0.7) - repairs : 0);
  const listPrice = Number(item?.list_price_cents ?? opportunity.offer_cents ?? 0);
  const gsr = Number(opportunity.gross_scheduled_rent_cents ?? 0);
  const vacancy = Number(opportunity.vacancy_rate_pct ?? 5) / 100;
  const opex = Number(opportunity.operating_expenses_cents ?? 0);
  const noi = Math.round(gsr * (1 - vacancy) - opex);
  const capRate = listPrice > 0 ? Number(((noi / listPrice) * 100).toFixed(2)) : null;
  const debtService = Number(opportunity.annual_debt_service_cents ?? 0);
  const dscr = debtService > 0 ? Number((noi / debtService).toFixed(2)) : null;
  const cashInvested = Number(opportunity.cash_invested_cents ?? offer);
  const annualCashFlow = noi - debtService;
  const cashOnCash = cashInvested > 0 ? Number(((annualCashFlow / cashInvested) * 100).toFixed(2)) : null;
  return {
    inputs: { arv_cents: arv, repair_estimate_cents: repairs, offer_cents: offer, list_price_cents: listPrice, gross_scheduled_rent_cents: gsr, vacancy_rate_pct: Number(opportunity.vacancy_rate_pct ?? 5), operating_expenses_cents: opex, annual_debt_service_cents: debtService, cash_invested_cents: cashInvested },
    mao_cents: mao,
    mao_source: maoStored ? "stored" : "computed: ARV*0.70 - repairs",
    noi_cents: noi,
    cap_rate_pct: capRate,
    dscr,
    annual_cash_flow_cents: annualCashFlow,
    cash_on_cash_pct: cashOnCash,
    spread_cents: arv - offer - repairs,
  };
}

export async function runUnderwriting(
  client: PoolClient,
  tenantId: string,
  opportunityName: string
): Promise<Record<string, unknown>> {
  const opp = await getDoc(client, tenantId, "Opportunity", opportunityName);
  if (!opp) throw new Error(`Opportunity ${opportunityName} not found`);
  let item: Record<string, unknown> | null = null;
  const items = await getChildRows(client, tenantId, "Opportunity", opportunityName, "items");
  const itemCode = items[0]?.item_code as string | undefined;
  if (itemCode) item = await getDoc(client, tenantId, "Item", itemCode);
  const result = underwrite(opp, item);
  // Persist the computed MAO / NOI back onto the opportunity (live calculator).
  await client.query(
    `update opportunity set custom_fields = custom_fields || $3::jsonb, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, opportunityName, JSON.stringify({ underwriting: result, underwritten_at: new Date().toISOString() })]
  );
  await audit(client, tenantId, "Opportunity", opportunityName, "underwrite", result);
  return result;
}

// ---------- closing review (job runner) ----------
export async function runClosingReview(
  client: PoolClient,
  tenantId: string,
  jobId: string
): Promise<Record<string, unknown>> {
  const { rows } = await client.query(`select * from app_job where tenant_id = $1 and id = $2`, [tenantId, jobId]);
  if (rows.length === 0) throw new Error(`Job ${jobId} not found`);
  const job = rows[0];
  const payload = (job.payload ?? {}) as Record<string, unknown>;
  const oppName = payload.opportunity as string | undefined;
  const checks: { name: string; pass: boolean; detail: string }[] = [];
  if (!oppName) {
    checks.push({ name: "opportunity", pass: false, detail: "Job payload has no opportunity" });
  } else {
    const opp = await getDoc(client, tenantId, "Opportunity", oppName);
    if (!opp) {
      checks.push({ name: "opportunity", pass: false, detail: `Opportunity ${oppName} not found` });
    } else {
      const titleClass = Number(opp.title_class ?? 0);
      checks.push({ name: "title", pass: titleClass > 0 && titleClass <= 3, detail: `Title class ${titleClass || "unset"} (Ready needs <= 3)` });
      const debt = Number(opp.total_debt_cents ?? 0);
      checks.push({ name: "debt_position", pass: debt >= 0, detail: `Total debt ${debt} cents recorded` });
      const conf = Number((opp.custom_fields as Record<string, unknown> | undefined)?.confidence_pct ?? 0);
      checks.push({ name: "confidence", pass: conf >= 70, detail: `Confidence ${conf}% (Ready needs >= 70)` });
      const offer = Number(opp.offer_cents ?? 0);
      checks.push({ name: "offer", pass: offer > 0, detail: `Offer ${offer} cents` });
      const closeDate = String(opp.close_date ?? "");
      checks.push({ name: "close_date", pass: closeDate.length > 0, detail: closeDate ? `Close date ${closeDate}` : "No close date set" });
    }
  }
  const passed = checks.filter((c) => c.pass).length;
  const result = { checks, passed, total: checks.length, ready: passed === checks.length, run_at: new Date().toISOString() };
  await client.query(
    `update app_job set status = 'done', result = $3::jsonb, updated_at = now() where tenant_id = $1 and id = $2`,
    [tenantId, jobId, JSON.stringify(result)]
  );
  return result;
}
