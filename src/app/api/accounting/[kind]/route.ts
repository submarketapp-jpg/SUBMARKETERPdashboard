// /api/accounting/:kind — the QuickBooks accounting screens on Frappe data.
//   GET coa?type=           Chart of accounts with GL balances (rolled up)
//   GET register?account=   Account register: GL lines + running balance + cleared flag
//   GET banking?account=    Bank accounts + Bank Transactions (for review / categorized / excluded) + rule suggestions
//   POST banking {action}   import | categorize | match | exclude | undo | apply_rules
//   GET reconcile?account=&ending=   Uncleared lines for a bank account + cleared balance
//   POST reconcile {account, statement_date, cleared:[{voucher_type,voucher_no}]}  sets clearance_date
import { handler, parseQuery, readJson } from "@/lib/route";
import { submitDocument } from "@/lib/lifecycle";
import { insertDoc } from "@/lib/doc";
import type { PoolClient } from "pg";

type Row = Record<string, unknown>;
const TABLE: Record<string, string> = { "Payment Entry": "payment_entry", "Journal Entry": "journal_entry", "Purchase Invoice": "purchase_invoice", "Sales Invoice": "sales_invoice", "Expense Claim": "expense_claim", "Loan Disbursement": "loan_disbursement", "Loan Repayment": "loan_repayment" };
const hasCol = new Map<string, boolean>();
async function colExists(c: PoolClient, table: string, col: string) {
  const k = `${table}.${col}`;
  if (!hasCol.has(k)) hasCol.set(k, (await c.query(`select 1 from information_schema.columns where table_name=$1 and column_name=$2`, [table, col])).rowCount! > 0);
  return hasCol.get(k)!;
}
const BANKISH = `('Bank','Cash','Credit Card')`;

export const GET = handler(async (c, t, req, p) => {
  const q = parseQuery(req);
  const kind = p.kind as string;

  if (kind === "coa") {
    const { rows } = await c.query(`
      select a.name, a.account_name, a.account_number, a.parent_account, a.is_group, a.root_type, a.account_type, coalesce(a.disabled,false) disabled,
             coalesce(sum(g.debit),0)::bigint debit, coalesce(sum(g.credit),0)::bigint credit
      from account a left join gl_entry g on g.tenant_id=a.tenant_id and g.account=a.name and not coalesce(g.is_cancelled,false)
      where a.tenant_id=$1 group by a.tenant_id, a.name order by coalesce(a.account_number, a.name)`, [t]);
    // Natural balance sign by root type, then roll leaves up into groups.
    const by = new Map<string, Row & { balance: number }>();
    for (const r of rows) {
      const debitNormal = ["Asset", "Expense"].includes(String(r.root_type));
      by.set(String(r.name), { ...r, balance: debitNormal ? Number(r.debit) - Number(r.credit) : Number(r.credit) - Number(r.debit) });
    }
    for (const r of rows) {
      if (r.is_group) continue;
      let parent = String(r.parent_account ?? "");
      const bal = by.get(String(r.name))!.balance;
      const seen = new Set<string>();
      while (parent && by.has(parent) && !seen.has(parent)) { seen.add(parent); by.get(parent)!.balance += bal; parent = String(by.get(parent)!.parent_account ?? ""); }
    }
    let out = [...by.values()];
    const type = q.get("type");
    if (type) out = out.filter((r) => r.account_type === type || r.root_type === type);
    return { accounts: out };
  }

  if (kind === "register") {
    const account = q.get("account");
    if (!account) throw new Error("account is required");
    const [acct] = (await c.query(`select * from account where tenant_id=$1 and name=$2`, [t, account])).rows;
    if (!acct) throw new Error(`Account ${account} not found`);
    const { rows } = await c.query(`select name, posting_date, voucher_type, voucher_no, party_type, party, against, remarks, debit, credit
      from gl_entry where tenant_id=$1 and account=$2 and not coalesce(is_cancelled,false) order by posting_date, creation`, [t, account]);
    const debitNormal = ["Asset", "Expense"].includes(String(acct.root_type));
    let bal = 0;
    const cleared = await clearedSet(c, t, rows);
    const lines = rows.map((r) => { bal += debitNormal ? Number(r.debit) - Number(r.credit) : Number(r.credit) - Number(r.debit); return { ...r, balance: bal, cleared: cleared.has(`${r.voucher_type}|${r.voucher_no}`) }; });
    return { account: acct, lines: lines.reverse(), balance: bal };
  }

  if (kind === "banking") {
    const { rows: accounts } = await c.query(`
      select a.name, a.account_name, a.account_type, coalesce(sum(g.debit - g.credit),0)::bigint balance,
        (select count(*) from bank_transaction bt join bank_account ba on ba.tenant_id=bt.tenant_id and ba.name=bt.bank_account where bt.tenant_id=a.tenant_id and ba.account=a.name and coalesce(bt.status,'Pending') in ('Pending','Unreconciled'))::int for_review,
        (select coalesce(sum(coalesce(bt.deposit,0)-coalesce(bt.withdrawal,0)),0) from bank_transaction bt join bank_account ba on ba.tenant_id=bt.tenant_id and ba.name=bt.bank_account where bt.tenant_id=a.tenant_id and ba.account=a.name and bt.docstatus<2)::bigint bank_balance,
        (select name from bank_account ba where ba.tenant_id=a.tenant_id and ba.account=a.name limit 1) bank_account
      from account a left join gl_entry g on g.tenant_id=a.tenant_id and g.account=a.name and not coalesce(g.is_cancelled,false)
      where a.tenant_id=$1 and not coalesce(a.is_group,false) and a.account_type in ${BANKISH} group by a.tenant_id, a.name order by a.name`, [t]);
    const account = q.get("account") || String((accounts.find((a) => a.bank_account) ?? accounts.find((a) => a.account_type === "Bank") ?? accounts[0])?.name ?? "");
    const tab = q.get("tab") ?? "review";
    const statuses = tab === "categorized" ? ["Reconciled", "Settled"] : tab === "excluded" ? ["Cancelled", "Excluded"] : ["Pending", "Unreconciled"];
    const { rows: txns } = await c.query(`select bt.* from bank_transaction bt join bank_account ba on ba.tenant_id=bt.tenant_id and ba.name=bt.bank_account
      where bt.tenant_id=$1 and ba.account=$2 and coalesce(bt.status,'Pending') = any($3) order by bt.date desc, bt.creation desc limit 500`, [t, account, statuses]);
    const rules = (await c.query(`select * from bank_transaction_rule where tenant_id=$1 order by priority, rule_name`, [t])).rows;
    const conds = (await c.query(`select * from bank_transaction_rule_description_conditions where tenant_id=$1`, [t])).rows;
    const withSuggest = txns.map((x) => ({ ...x, suggestion: matchRule(x, rules, conds) }));
    // Possible matches: posted vouchers of the same amount within 10 days.
    const matches: Record<string, Row[]> = {};
    for (const x of txns.slice(0, 100)) {
      if (tab !== "review") break;
      const amt = Number(x.deposit || 0) - Number(x.withdrawal || 0);
      const { rows: m } = await c.query(`select voucher_type, voucher_no, posting_date, party, (debit-credit) amount from gl_entry
        where tenant_id=$1 and account=$2 and not coalesce(is_cancelled,false) and (debit-credit)=$3 and abs(posting_date - $4::date) <= 10 limit 3`, [t, account, amt, x.date]);
      if (m.length) matches[String(x.name)] = m;
    }
    return { accounts, account, tab, txns: withSuggest, matches, rules };
  }

  if (kind === "reconcile") {
    const account = q.get("account");
    if (!account) {
      const { rows } = await c.query(`select name, account_name from account where tenant_id=$1 and not coalesce(is_group,false) and account_type in ${BANKISH} order by name`, [t]);
      return { accounts: rows };
    }
    const until = q.get("ending") ?? new Date().toISOString().slice(0, 10);
    const { rows } = await c.query(`select posting_date, voucher_type, voucher_no, party, remarks, debit, credit from gl_entry
      where tenant_id=$1 and account=$2 and not coalesce(is_cancelled,false) and posting_date <= $3 order by posting_date, creation`, [t, account, until]);
    const cleared = await clearedSet(c, t, rows);
    let clearedBal = 0;
    const open: Row[] = [];
    for (const r of rows) {
      if (cleared.has(`${r.voucher_type}|${r.voucher_no}`)) clearedBal += Number(r.debit) - Number(r.credit);
      else open.push(r);
    }
    const { rows: accts } = await c.query(`select name, account_name from account where tenant_id=$1 and not coalesce(is_group,false) and account_type in ${BANKISH} order by name`, [t]);
    const last = (await c.query(`select value from app_user_pref where tenant_id=$1 and owner='_shared' and key=$2 limit 1`, [t, `reconcile:${account}`])).rows[0]?.value ?? null;
    return { accounts: accts, account, beginning: clearedBal, open, last };
  }
  throw new Error(`Unknown accounting view ${kind}`);
});

export const POST = handler(async (c, t, req, p, u) => {
  const kind = p.kind as string;
  const b = await readJson(req);

  if (kind === "reconcile") {
    const date = String(b.statement_date ?? new Date().toISOString().slice(0, 10));
    let n = 0;
    for (const v of (b.cleared ?? []) as { voucher_type: string; voucher_no: string }[]) {
      const table = TABLE[v.voucher_type];
      if (!table) continue;
      if (await colExists(c, table, "clearance_date")) await c.query(`update ${table} set clearance_date=$3 where tenant_id=$1 and name=$2`, [t, v.voucher_no, date]);
      else await c.query(`update ${table} set custom_fields = custom_fields || jsonb_build_object('clearance_date', $3::text) where tenant_id=$1 and name=$2`, [t, v.voucher_no, date]);
      n++;
    }
    if (b.account) {
      await c.query(`insert into app_user_pref (tenant_id, owner, key, value) values ($1,$2,$3,$4::jsonb)
        on conflict (tenant_id, owner, key) do update set value=excluded.value, updated_at=now()`, [t, "_shared", `reconcile:${b.account}`, JSON.stringify({ statement_date: date, ending_balance: b.ending_balance ?? null, by: u.email })]);
    }
    return { cleared: n };
  }

  if (kind === "banking") {
    const action = String(b.action);
    if (action === "import") {
      // rows: [{date, description, amount (cents, + deposit / - withdrawal), reference}]
      const account = String(b.account ?? "");
      let ba = (await c.query(`select name from bank_account where tenant_id=$1 and account=$2 limit 1`, [t, account])).rows[0]?.name as string | undefined;
      if (!ba) {
        const [co] = (await c.query(`select name from company where tenant_id=$1 order by creation limit 1`, [t])).rows;
        let bank = (await c.query(`select name from bank where tenant_id=$1 limit 1`, [t])).rows[0]?.name as string | undefined;
        if (!bank) bank = String((await insertDoc(c, t, "Bank", { bank_name: "My Bank" })).name);
        ba = String((await insertDoc(c, t, "Bank Account", { account_name: account.replace(/^\d+ - /, "").replace(/ - [A-Z]+$/, ""), account, bank, is_company_account: 1, company: co?.name })).name);
      }
      let created = 0;
      for (const r of (b.rows ?? []) as Row[]) {
        const amt = Math.round(Number(r.amount ?? 0));
        if (!r.date || !amt) continue;
        const dup = await c.query(`select 1 from bank_transaction where tenant_id=$1 and bank_account=$2 and date=$3 and coalesce(deposit,0)-coalesce(withdrawal,0)=$4 and coalesce(description,'')=$5 limit 1`, [t, ba, r.date, amt, String(r.description ?? "")]);
        if (dup.rowCount) continue;
        const doc = await insertDoc(c, t, "Bank Transaction", { date: r.date, bank_account: ba, description: r.description ?? "", reference_number: r.reference ?? null, deposit: amt > 0 ? amt : 0, withdrawal: amt < 0 ? -amt : 0, unallocated_amount: Math.abs(amt), allocated_amount: 0, status: "Pending" });
        await c.query(`update bank_transaction set docstatus=1 where tenant_id=$1 and name=$2`, [t, doc.name]);
        created++;
      }
      return { created, bank_account: ba };
    }
    const name = String(b.name ?? "");
    const [x] = (await c.query(`select bt.*, ba.account gl_account, ba.company from bank_transaction bt join bank_account ba on ba.tenant_id=bt.tenant_id and ba.name=bt.bank_account where bt.tenant_id=$1 and bt.name=$2`, [t, name])).rows;
    if (!x && action !== "apply_rules") throw new Error(`Bank transaction ${name} not found`);
    if (action === "exclude") { await c.query(`update bank_transaction set status='Excluded' where tenant_id=$1 and name=$2`, [t, name]); return { ok: true }; }
    if (action === "undo") {
      const voucher = x.custom_fields?.voucher as { doctype: string; name: string } | undefined;
      await c.query(`update bank_transaction set status='Pending', allocated_amount=0, unallocated_amount=coalesce(deposit,0)+coalesce(withdrawal,0), custom_fields = custom_fields - 'voucher' where tenant_id=$1 and name=$2`, [t, name]);
      return { ok: true, voucher };
    }
    if (action === "match") {
      await c.query(`update bank_transaction set status='Reconciled', allocated_amount=coalesce(deposit,0)+coalesce(withdrawal,0), unallocated_amount=0, custom_fields = custom_fields || jsonb_build_object('voucher', jsonb_build_object('doctype', $3::text, 'name', $4::text)) where tenant_id=$1 and name=$2`, [t, name, b.voucher_type, b.voucher_no]);
      const table = TABLE[String(b.voucher_type)];
      if (table && (await colExists(c, table, "clearance_date"))) await c.query(`update ${table} set clearance_date=$3 where tenant_id=$1 and name=$2`, [t, b.voucher_no, x.date]);
      return { ok: true };
    }
    if (action === "categorize") {
      // Book a Journal Entry (Bank Entry) between the bank GL account and the chosen category.
      const category = String(b.account ?? "");
      if (!category) throw new Error("Choose a category account");
      const dep = Number(x.deposit || 0), wd = Number(x.withdrawal || 0);
      const amt = dep || wd;
      const party = b.party ? { party_type: b.party_type ?? (dep ? "Customer" : "Supplier"), party: b.party } : {};
      const je = await insertDoc(c, t, "Journal Entry", {
        voucher_type: "Bank Entry", posting_date: x.date, company: x.company, cheque_no: x.reference_number ?? null, cheque_date: x.date, user_remark: b.memo ?? x.description ?? "",
        accounts: dep
          ? [{ account: x.gl_account, debit_in_account_currency: amt, credit_in_account_currency: 0 }, { account: category, debit_in_account_currency: 0, credit_in_account_currency: amt, ...party }]
          : [{ account: category, debit_in_account_currency: amt, credit_in_account_currency: 0, ...party }, { account: x.gl_account, debit_in_account_currency: 0, credit_in_account_currency: amt }],
        total_debit: amt, total_credit: amt,
      });
      await submitDocument(c, t, "Journal Entry", String(je.name));
      await c.query(`update journal_entry set clearance_date=$3 where tenant_id=$1 and name=$2`, [t, je.name, x.date]);
      await c.query(`update bank_transaction set status='Reconciled', allocated_amount=$3, unallocated_amount=0, party_type=$4, party=$5, custom_fields = custom_fields || jsonb_build_object('voucher', jsonb_build_object('doctype','Journal Entry','name', $6::text), 'category', $7::text) where tenant_id=$1 and name=$2`,
        [t, name, amt, (party as Row).party_type ?? null, (party as Row).party ?? null, je.name, category]);
      return { ok: true, journal_entry: je.name };
    }
    throw new Error(`Unknown banking action ${action}`);
  }
  throw new Error(`Unsupported POST ${kind}`);
});

async function clearedSet(c: PoolClient, t: string, rows: Row[]) {
  const set = new Set<string>();
  const by = new Map<string, string[]>();
  for (const r of rows) { const k = String(r.voucher_type); if (!by.has(k)) by.set(k, []); by.get(k)!.push(String(r.voucher_no)); }
  for (const [dt, names] of by) {
    const table = TABLE[dt];
    if (!table) continue;
    const col = (await colExists(c, table, "clearance_date")) ? "clearance_date::text" : `custom_fields->>'clearance_date'`;
    const { rows: r } = await c.query(`select name from ${table} where tenant_id=$1 and name = any($2) and ${col} is not null`, [t, names]);
    for (const x of r) set.add(`${dt}|${x.name}`);
  }
  return set;
}

function matchRule(x: Row, rules: Row[], conds: Row[]) {
  const dep = Number(x.deposit || 0) > 0;
  const amt = Number(x.deposit || 0) || Number(x.withdrawal || 0);
  const desc = String(x.description ?? "").toLowerCase();
  for (const r of rules) {
    if (r.transaction_type === "Deposit" && !dep) continue;
    if (r.transaction_type === "Withdrawal" && dep) continue;
    if (r.min_amount && amt < Number(r.min_amount)) continue;
    if (r.max_amount && amt > Number(r.max_amount)) continue;
    const cs = conds.filter((c) => c.parent === r.name);
    const ok = cs.every((c) => {
      const v = String(c.value ?? "").toLowerCase();
      if (c.check === "Starts With") return desc.startsWith(v);
      if (c.check === "Ends With") return desc.endsWith(v);
      if (c.check === "Regex") { try { return new RegExp(String(c.value), "i").test(String(x.description ?? "")); } catch { return false; } }
      return desc.includes(v);
    });
    if (ok) return { rule: r.name, rule_name: r.rule_name, account: r.account, party_type: r.party_type, party: r.party };
  }
  return null;
}
