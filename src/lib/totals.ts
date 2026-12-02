// lib/totals.ts — Frappe's calculate_taxes_and_totals, server side.
// Every selling/buying transaction recomputes its line amounts, taxes and
// totals on save — the client never decides the grand total. Integer cents.
// Only touches fields the payload's DocType actually has (by name).
const TXN = new Set([
  "Sales Invoice", "Purchase Invoice", "Quotation", "Sales Order", "Purchase Order",
  "Delivery Note", "Purchase Receipt", "Supplier Quotation", "POS Invoice",
]);

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);

export function isTransaction(doctype: string) {
  return TXN.has(doctype);
}

export function calculateTotals(doctype: string, doc: Row, existing?: Row): Row {
  if (!TXN.has(doctype)) return doc;
  const items = Array.isArray(doc.items) ? (doc.items as Row[]) : null;
  if (!items) return doc; // header-only patch: leave totals alone
  let total = 0;
  let totalQty = 0;
  for (const it of items) {
    const qty = num(it.qty) || (it.rate || it.amount ? 1 : 0);
    it.qty = qty;
    let rate = Math.round(num(it.rate));
    if (!rate && num(it.amount) && qty) rate = Math.round(num(it.amount) / qty);
    const disc = num(it.discount_percentage);
    if (disc) {
      it.price_list_rate = it.price_list_rate ?? rate;
      rate = Math.round(num(it.price_list_rate) * (1 - disc / 100));
    }
    it.rate = rate;
    const amount = Math.round(qty * rate);
    it.amount = amount;
    it.net_rate = rate;
    it.net_amount = amount;
    it.base_rate = rate;
    it.base_amount = amount;
    it.base_net_rate = rate;
    it.base_net_amount = amount;
    if (!it.item_name) it.item_name = (it.description as string) || (it.item_code as string) || "Item";
    if (!it.uom) it.uom = "Nos";
    if (it.conversion_factor === undefined || it.conversion_factor === null) it.conversion_factor = 1;
    it.stock_qty = qty * num(it.conversion_factor || 1);
    total += amount;
    totalQty += qty;
  }
  const discount = Math.round(
    num(doc.additional_discount_percentage) ? (total * num(doc.additional_discount_percentage)) / 100 : num(doc.discount_amount)
  );
  const net = total - discount;
  let running = net;
  let taxTotal = 0;
  const taxes = Array.isArray(doc.taxes) ? (doc.taxes as Row[]) : [];
  for (const t of taxes) {
    const type = String(t.charge_type || "On Net Total");
    let amt = 0;
    if (type === "Actual") amt = Math.round(num(t.tax_amount));
    else if (type === "On Previous Row Total") amt = Math.round((running * num(t.rate)) / 100);
    else amt = Math.round((net * num(t.rate)) / 100);
    const deduct = String(t.add_deduct_tax ?? "Add") === "Deduct";
    const signed = deduct ? -amt : amt;
    t.tax_amount = amt;
    t.base_tax_amount = amt;
    t.tax_amount_after_discount_amount = amt;
    t.base_tax_amount_after_discount_amount = amt;
    running += signed;
    t.total = running;
    t.base_total = running;
    taxTotal += signed;
  }
  const grand = net + taxTotal;
  const set = (k: string, v: unknown) => {
    doc[k] = v;
  };
  set("total_qty", totalQty);
  set("total", total);
  set("base_total", total);
  set("net_total", net);
  set("base_net_total", net);
  set("discount_amount", discount);
  set("base_discount_amount", discount);
  set("total_taxes_and_charges", taxTotal);
  set("base_total_taxes_and_charges", taxTotal);
  set("grand_total", grand);
  set("base_grand_total", grand);
  set("rounded_total", grand);
  set("base_rounded_total", grand);
  set("rounding_adjustment", 0);
  set("base_rounding_adjustment", 0);
  set("in_words", inWords(grand));
  if (doctype === "Sales Invoice" || doctype === "Purchase Invoice" || doctype === "POS Invoice") {
    const paid = doc.is_pos || doc.is_paid ? grand : num(existing?.paid_amount ?? doc.paid_amount);
    if (doc.is_pos || doc.is_paid) {
      set("paid_amount", grand);
      set("base_paid_amount", grand);
    }
    set("outstanding_amount", Math.max(grand - (doc.is_pos || doc.is_paid ? grand : 0), 0));
    void paid;
  }
  if (doctype === "Purchase Invoice") {
    set("taxes_and_charges_added", taxes.filter((t) => t.add_deduct_tax !== "Deduct").reduce((s, t) => s + num(t.tax_amount), 0));
    set("taxes_and_charges_deducted", taxes.filter((t) => t.add_deduct_tax === "Deduct").reduce((s, t) => s + num(t.tax_amount), 0));
  }
  if (doctype === "Sales Invoice" && doc.is_pos) {
    const pays = Array.isArray(doc.payments) ? (doc.payments as Row[]) : [];
    if (pays.length === 1 && !num(pays[0].amount)) pays[0].amount = grand;
    for (const p of pays) p.base_amount = p.amount;
  }
  return doc;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + words(n % 100) : "");
  for (const [v, w] of [[1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]] as const) {
    if (n >= v) return words(Math.floor(n / v)) + " " + w + (n % v ? " " + words(n % v) : "");
  }
  return String(n);
}
export function inWords(cents: number): string {
  const neg = cents < 0;
  const c = Math.abs(Math.round(cents));
  const d = Math.floor(c / 100);
  const r = c % 100;
  return `${neg ? "Minus " : ""}USD ${d === 0 ? "Zero" : words(d)}${r ? ` and ${r}/100` : ""} only.`;
}

// ---------- set_missing_values (Frappe AccountsController) ----------
// Fills company, party accounts, line income/expense accounts, cost center,
// currencies and price lists from Company defaults so QuickBooks-style
// screens can send only what the user typed.
import type { PoolClient } from "pg";
import { getFields } from "./meta";
export async function setMissingValues(client: PoolClient, tenantId: string, doctype: string, doc: Row): Promise<Row> {
  const needs = ["Sales Invoice", "Purchase Invoice", "Payment Entry", "Journal Entry", "Quotation", "Sales Order", "Purchase Order",
    "Expense Claim", "Loan", "Loan Application", "Loan Disbursement", "Loan Repayment", "Project", "Delivery Note", "Purchase Receipt", "Stock Entry"];
  if (doctype === "Item") {
    // Properties/courses/assets are Items in Frappe terms; give them sane
    // defaults so the "Add property" form only asks real-estate questions.
    if (!doc.item_code && doc.item_name) doc.item_code = String(doc.item_name).slice(0, 140);
    if (!doc.item_group) {
      const want = doc.item_type === "property" ? "Properties" : doc.item_type === "service" || doc.item_type === "course" ? "Services" : "Products";
      const g = await client.query(`select name from item_group where tenant_id=$1 and name = any($2) order by name = $3 desc limit 1`, [tenantId, [want, "All Item Groups"], want]);
      if (g.rows[0]) doc.item_group = g.rows[0].name;
    }
    if (!doc.stock_uom) doc.stock_uom = "Nos";
    if (doc.item_type === "property" && (doc.is_stock_item === undefined || doc.is_stock_item === null)) doc.is_stock_item = 0;
    return doc;
  }
  if ((doctype === "Loan Application" || doctype === "Loan") && doc.applicant && !doc.applicant_name) {
    const t = doc.applicant_type === "Employee" ? ["employee", "employee_name"] : ["customer", "customer_name"];
    const r = await client.query(`select ${t[1]} n from ${t[0]} where tenant_id=$1 and name=$2`, [tenantId, doc.applicant]);
    if (r.rows[0]?.n) doc.applicant_name = r.rows[0].n;
  }
  if (doctype === "Loan" && !doc.amortization_type) {
    let a: unknown = null;
    if (doc.loan_product) {
      const r = await client.query(`select custom_fields->>'amortization_type' a from loan_product where tenant_id=$1 and name=$2`, [tenantId, doc.loan_product]);
      a = r.rows[0]?.a;
    }
    doc.amortization_type = a || "equal_installments";
  }
  if (!needs.includes(doctype)) return doc;
  const q = doc.company
    ? await client.query(`select * from company where tenant_id=$1 and name=$2`, [tenantId, doc.company])
    : await client.query(`select * from company where tenant_id=$1 order by creation limit 1`, [tenantId]);
  const co = q.rows[0] as Record<string, string> | undefined;
  if (!co) return doc;
  const today = new Date().toISOString().slice(0, 10);
  const known = new Set((await getFields(tenantId, doctype)).map((f) => f.fieldname));
  const def = (k: string, v: unknown) => {
    if (!known.has(k)) return;
    if (doc[k] === undefined || doc[k] === null || doc[k] === "") doc[k] = v;
  };
  def("company", co.name);
  if (doctype !== "Quotation" && doctype !== "Sales Order" && doctype !== "Purchase Order") def("posting_date", today);
  else def("transaction_date", today);
  const cur = co.default_currency || "USD";
  if (["Sales Invoice", "Purchase Invoice", "Quotation", "Sales Order", "Purchase Order", "Delivery Note", "Purchase Receipt", "Expense Claim"].includes(doctype)) {
    def("currency", cur);
    def("conversion_rate", 1);
    def("price_list_currency", cur);
    def("plc_conversion_rate", 1);
    def("exchange_rate", 1);
  }
  if (["Sales Invoice", "Quotation", "Sales Order", "Delivery Note"].includes(doctype)) def("selling_price_list", "Standard Selling");
  if (["Purchase Invoice", "Purchase Order", "Purchase Receipt"].includes(doctype)) def("buying_price_list", "Standard Buying");
  if (doctype === "Quotation") {
    def("quotation_to", "Customer");
    def("order_type", "Sales");
    def("status", "Draft");
  }
  if (doctype === "Sales Invoice") {
    def("debit_to", co.default_receivable_account);
    def("due_date", doc.posting_date);
  }
  if (doctype === "Purchase Invoice") {
    def("credit_to", co.default_payable_account);
    def("bill_date", doc.posting_date);
    def("due_date", doc.posting_date);
    if (doc.is_paid) def("cash_bank_account", co.default_bank_account);
  }
  if (doctype === "Expense Claim") def("payable_account", co.default_payable_account);
  if (doctype === "Payment Entry") {
    const t = String(doc.payment_type || "Receive");
    doc.payment_type = t;
    if (t === "Receive") {
      def("party_type", "Customer");
      def("paid_from", co.default_receivable_account);
      def("paid_to", co.default_bank_account);
    } else if (t === "Pay") {
      def("party_type", "Supplier");
      def("paid_from", co.default_bank_account);
      def("paid_to", co.default_payable_account);
    }
    def("paid_amount", doc.received_amount ?? 0);
    def("received_amount", doc.paid_amount);
    def("base_paid_amount", doc.paid_amount);
    def("base_received_amount", doc.received_amount);
    def("source_exchange_rate", 1);
    def("target_exchange_rate", 1);
    def("paid_from_account_currency", cur);
    def("paid_to_account_currency", cur);
    const refs = Array.isArray(doc.references) ? (doc.references as Row[]) : [];
    doc.total_allocated_amount = refs.reduce((s, r) => s + num(r.allocated_amount), 0);
    doc.unallocated_amount = Math.max(num(doc.paid_amount) - num(doc.total_allocated_amount), 0);
  }
  if (doctype === "Journal Entry") {
    def("voucher_type", "Journal Entry");
    const rows = Array.isArray(doc.accounts) ? (doc.accounts as Row[]) : [];
    let dr = 0, cr = 0;
    for (const r of rows) {
      r.debit_in_account_currency = r.debit_in_account_currency ?? r.debit ?? 0;
      r.credit_in_account_currency = r.credit_in_account_currency ?? r.credit ?? 0;
      r.debit = r.debit_in_account_currency;
      r.credit = r.credit_in_account_currency;
      r.exchange_rate = r.exchange_rate ?? 1;
      r.account_currency = r.account_currency ?? cur;
      if (!r.cost_center) r.cost_center = co.cost_center;
      dr += num(r.debit);
      cr += num(r.credit);
    }
    if (rows.length) {
      doc.total_debit = dr;
      doc.total_credit = cr;
      doc.difference = dr - cr;
    }
  }
  const items = Array.isArray(doc.items) ? (doc.items as Row[]) : [];
  for (const it of items) {
    if (!it.cost_center) it.cost_center = co.cost_center;
    if (["Sales Invoice", "Quotation", "Sales Order", "Delivery Note"].includes(doctype) && !it.income_account) {
      if (it.item_code) {
        const { rows } = await client.query(`select custom_fields->>'income_account' a from item where tenant_id=$1 and name=$2`, [tenantId, it.item_code]);
        it.income_account = rows[0]?.a || co.default_income_account;
      } else it.income_account = co.default_income_account;
    }
    if (["Purchase Invoice", "Purchase Order", "Purchase Receipt"].includes(doctype) && !it.expense_account) it.expense_account = co.default_expense_account;
    if (it.item_code && !it.item_name) {
      const { rows } = await client.query(`select item_name, stock_uom, description from item where tenant_id=$1 and name=$2`, [tenantId, it.item_code]);
      if (rows[0]) {
        it.item_name = rows[0].item_name;
        it.uom = it.uom || rows[0].stock_uom;
        it.description = it.description || rows[0].description;
      }
    }
    if (it.ordered_qty === undefined && doctype === "Quotation") it.ordered_qty = 0;
  }
  const taxes = Array.isArray(doc.taxes) ? (doc.taxes as Row[]) : [];
  for (const t of taxes) {
    if (!t.description) t.description = String(t.account_head ?? "Tax");
    if (!t.charge_type) t.charge_type = "On Net Total";
    if (doctype.startsWith("Purchase")) {
      t.category = t.category || "Total";
      t.add_deduct_tax = t.add_deduct_tax || "Add";
    }
  }
  const pays = Array.isArray(doc.payments) ? (doc.payments as Row[]) : [];
  for (const p of pays) {
    if (!p.account && p.mode_of_payment) {
      const { rows } = await client.query(`select default_account from mode_of_payment_account where tenant_id=$1 and parent=$2 and company=$3 limit 1`, [tenantId, p.mode_of_payment, co.name]);
      p.account = rows[0]?.default_account || co.default_cash_account;
    }
  }
  return doc;
}
