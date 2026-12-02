// lib/setup.ts — the ERPNext setup wizard, QuickBooks flavored.
// Creates the Company, a US real-estate-investor chart of accounts (Frappe
// tree: root_type/report_type/account_type, "Name - ABBR" naming, lft/rgt),
// Cost Center, Warehouse, Fiscal Year, mode-of-payment accounts and writes
// every Company default_* account so GL posting works out of the box.
import { seedLending } from "./setup-lending";
import { PoolClient } from "pg";

type A = [name: string, number: string | null, type: string | null, children?: A[]];
// [account_name, account_number, account_type, children]
const CHART: Record<string, { report: string; tree: A[] }> = {
  Asset: {
    report: "Balance Sheet",
    tree: [
      ["Current Assets", "1000", null, [
        ["Bank Accounts", "1100", null, [["Operating Checking", "1110", "Bank"], ["Savings", "1120", "Bank"], ["Escrow / Trust Account", "1130", "Bank"]]],
        ["Cash In Hand", "1050", null, [["Cash", "1051", "Cash"], ["Undeposited Funds", "1060", "Cash"]]],
        ["Accounts Receivable", "1200", null, [["Accounts Receivable (A/R)", "1210", "Receivable"], ["Tenant Receivables", "1220", "Receivable"], ["Loans Receivable", "1230", "Receivable"]]],
        ["Stock Assets", "1300", null, [["Inventory Asset", "1310", "Stock"], ["Properties Held for Resale", "1320", "Stock"]]],
        ["Prepaid Expenses", "1400", null],
        ["Earnest Money Deposits", "1450", null],
      ]],
      ["Fixed Assets", "1500", null, [
        ["Rental Properties", "1510", "Fixed Asset"], ["Land", "1520", "Fixed Asset"], ["Buildings & Improvements", "1530", "Fixed Asset"],
        ["Furniture & Equipment", "1540", "Fixed Asset"], ["Vehicles", "1550", "Fixed Asset"],
        ["Accumulated Depreciation", "1590", "Accumulated Depreciation"], ["Capital Work in Progress", "1595", "Capital Work in Progress"],
      ]],
    ],
  },
  Liability: {
    report: "Balance Sheet",
    tree: [
      ["Current Liabilities", "2000", null, [
        ["Accounts Payable", "2100", null, [["Accounts Payable (A/P)", "2110", "Payable"], ["Expense Claims Payable", "2120", "Payable"]]],
        ["Credit Cards", "2200", null, [["Business Credit Card", "2210", "Payable"]]],
        ["Duties and Taxes", "2300", null, [["Sales Tax Payable", "2310", "Tax"], ["Payroll Liabilities", "2320", "Tax"]]],
        ["Tenant Security Deposits", "2400", null],
        ["Stock Received But Not Billed", "2450", "Stock Received But Not Billed"],
        ["Customer Deposits", "2500", null],
      ]],
      ["Long-Term Liabilities", "2700", null, [["Mortgages Payable", "2710", null], ["Private Money Notes", "2720", null], ["Lines of Credit", "2730", null]]],
    ],
  },
  Equity: {
    report: "Balance Sheet",
    tree: [["Owner's Equity", "3000", null, [["Owner Investment", "3100", "Equity"], ["Owner Draws", "3200", "Equity"], ["Retained Earnings", "3900", "Equity"], ["Opening Balance Equity", "3950", "Equity"]]]],
  },
  Income: {
    report: "Profit and Loss",
    tree: [
      ["Direct Income", "4000", null, [
        ["Sales of Product Income", "4010", null], ["Property Sales", "4100", null], ["Assignment Fees", "4200", null],
        ["Rental Income", "4300", null], ["Services", "4400", null], ["Loan Origination Fees", "4500", null],
      ]],
      ["Indirect Income", "4800", null, [["Interest Income", "4810", null], ["Late Fees", "4820", null], ["Discounts Given", "4890", null]]],
    ],
  },
  Expense: {
    report: "Profit and Loss",
    tree: [
      ["Cost of Goods Sold", "5000", null, [
        ["Cost of Goods Sold", "5010", "Cost of Goods Sold"], ["Property Acquisition Costs", "5100", null], ["Rehab & Renovation", "5200", null],
        ["Closing Costs", "5300", null], ["Stock Adjustment", "5400", "Stock Adjustment"],
      ]],
      ["Operating Expenses", "6000", null, [
        ["Advertising & Marketing", "6010", null], ["Bank Charges", "6020", "Chargeable"], ["Contractors", "6030", null],
        ["Insurance", "6040", null], ["Interest Expense", "6050", null], ["Legal & Professional Fees", "6060", null],
        ["Meals", "6070", null], ["Office Supplies & Software", "6080", null], ["Property Management Fees", "6090", null],
        ["Property Taxes", "6100", null], ["Rent or Lease", "6110", null], ["Repairs & Maintenance", "6120", null],
        ["Travel", "6130", null], ["Utilities", "6140", null], ["Payroll Expenses", "6150", null],
        ["Depreciation", "6160", "Depreciation"], ["Round Off", "6170", "Round Off"], ["General Expenses", "6900", null],
      ]],
    ],
  },
};

export type SetupInput = {
  company_name: string;
  abbr?: string;
  country?: string;
  default_currency?: string;
  fiscal_year_start?: string; // YYYY-MM-DD
  tax_id?: string;
  email?: string;
  phone_no?: string;
  website?: string;
  domain?: string;
};

export function makeAbbr(name: string) {
  const w = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w.map((x) => x[0]).join("") : (w[0] ?? "CO").slice(0, 3)).toUpperCase().slice(0, 5);
}

export async function setupCompany(client: PoolClient, tenantId: string, input: SetupInput) {
  const name = input.company_name.trim();
  if (!name) throw new Error("Company name is required");
  const abbr = (input.abbr || makeAbbr(name)).toUpperCase();
  const currency = input.default_currency || "USD";
  const existing = await client.query(`select name from company where tenant_id = $1 and name = $2`, [tenantId, name]);
  if (existing.rows.length) throw new Error(`Company ${name} already exists`);
  const clash = await client.query(`select 1 from account where name like $1 limit 1`, [`% - ${abbr}`]);
  if (clash.rows.length) throw new Error(`Abbreviation ${abbr} is already in use. Choose a different abbreviation.`);

  await client.query(
    `insert into company (name, tenant_id, docstatus, owner, company_name, abbr, default_currency, country, tax_id, email, phone_no, website, domain, enable_perpetual_inventory, valuation_method, custom_fields)
     values ($1,$2,0,'system',$1,$3,$4,$5,$6,$7,$8,$9,$10,false,'FIFO','{}'::jsonb)`,
    [name, tenantId, abbr, currency, input.country || "United States", input.tax_id ?? null, input.email ?? null, input.phone_no ?? null, input.website ?? null, input.domain || "Real Estate"]
  );

  // Accounts: nested-set insert.
  let counter = 1;
  const byLabel: Record<string, string> = {};
  const ins = async (label: string, num: string | null, type: string | null, isGroup: boolean, parent: string, root: string, report: string, children?: A[]) => {
    const acctName = `${num ? num + " - " : ""}${label} - ${abbr}`;
    const lft = counter++;
    await client.query(
      `insert into account (name, tenant_id, docstatus, owner, account_name, account_number, is_group, company, root_type, report_type, account_currency, parent_account, account_type, lft, rgt, disabled, custom_fields)
       values ($1,$2,0,'system',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,false,'{}'::jsonb)`,
      [acctName, tenantId, label, num, isGroup, name, root, report, currency, parent, type, lft]
    );
    byLabel[label] = acctName;
    for (const c of children ?? []) await ins(c[0], c[1], c[2], Boolean(c[3]), acctName, root, report, c[3]);
    await client.query(`update account set rgt = $3 where tenant_id = $1 and name = $2`, [tenantId, acctName, counter++]);
  };
  for (const [root, def] of Object.entries(CHART)) {
    const rootLabel = { Asset: "Application of Funds (Assets)", Liability: "Source of Funds (Liabilities)", Equity: "Equity", Income: "Income", Expense: "Expenses" }[root]!;
    await ins(rootLabel, null, null, true, "", root, def.report, def.tree);
  }

  const cc = `Main - ${abbr}`;
  await client.query(
    `insert into cost_center (name, tenant_id, docstatus, owner, cost_center_name, parent_cost_center, company, is_group, lft, rgt, custom_fields) values ($1,$2,0,'system',$3,'',$4,true,1,4,'{}'),($5,$2,0,'system','Main',$1,$4,false,2,3,'{}')`,
    [`${name} - ${abbr}`, tenantId, name, name, cc]
  );
  const wh = `Stores - ${abbr}`;
  await client.query(
    `insert into warehouse (name, tenant_id, docstatus, owner, warehouse_name, company, is_group, parent_warehouse, account, custom_fields)
     values ($1,$2,0,'system','All Warehouses',$3,true,null,null,'{}'),($4,$2,0,'system','Stores',$3,false,$1,$5,'{}'),($6,$2,0,'system','Properties',$3,false,$1,$7,'{}')`,
    [`All Warehouses - ${abbr}`, tenantId, name, wh, byLabel["Inventory Asset"], `Properties - ${abbr}`, byLabel["Properties Held for Resale"]]
  );

  // Fiscal year (calendar unless given).
  const start = input.fiscal_year_start || `${new Date().getFullYear()}-01-01`;
  const sd = new Date(start + "T00:00:00Z");
  for (const offset of [-1, 0, 1]) {
    const s = new Date(Date.UTC(sd.getUTCFullYear() + offset, sd.getUTCMonth(), sd.getUTCDate()));
    const e = new Date(Date.UTC(s.getUTCFullYear() + 1, s.getUTCMonth(), s.getUTCDate() - 1));
    const label = s.getUTCMonth() === 0 && s.getUTCDate() === 1 ? String(s.getUTCFullYear()) : `${s.getUTCFullYear()}-${e.getUTCFullYear()}`;
    await client.query(
      `insert into fiscal_year (name, tenant_id, docstatus, owner, year, year_start_date, year_end_date, disabled, custom_fields)
       values ($1,$2,0,'system',$1,$3,$4,false,'{}') on conflict (tenant_id, name) do nothing`,
      [label, tenantId, s.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]
    );
  }

  const d = (l: string) => byLabel[l];
  await client.query(
    `update company set default_bank_account=$3, default_cash_account=$4, default_receivable_account=$5, default_payable_account=$6,
       default_income_account=$7, default_expense_account=$8, cost_center=$9, round_off_account=$10, round_off_cost_center=$9,
       write_off_account=$11, bank_charges_account=$12, default_inventory_account=$13, stock_adjustment_account=$14,
       stock_received_but_not_billed=$15, accumulated_depreciation_account=$16, depreciation_expense_account=$17,
       default_discount_account=$18, default_warehouse=$19, capital_work_in_progress_account=$20, depreciation_cost_center=$9, modified=now()
     where tenant_id=$1 and name=$2`,
    [tenantId, name, d("Operating Checking"), d("Cash"), d("Accounts Receivable (A/R)"), d("Accounts Payable (A/P)"),
      d("Sales of Product Income"), d("General Expenses"), cc, d("Round Off"), d("General Expenses"), d("Bank Charges"),
      d("Inventory Asset"), d("Stock Adjustment"), d("Stock Received But Not Billed"), d("Accumulated Depreciation"), d("Depreciation"),
      d("Discounts Given"), wh, d("Capital Work in Progress")]
  );

  // Mode of payment → default account per company (Frappe: Mode of Payment Account).
  const mop: Record<string, string> = { Cash: d("Cash"), "Bank Transfer": d("Operating Checking"), "Credit Card": d("Business Credit Card"), Check: d("Operating Checking") };
  for (const [m, acct] of Object.entries(mop)) {
    await client.query(
      `insert into mode_of_payment_account (name, tenant_id, docstatus, parent, parentfield, parenttype, idx, company, default_account, data)
       select $1,$2,0,$3,'accounts','Mode of Payment',0,$4,$5,'{}'::jsonb where exists (select 1 from mode_of_payment where tenant_id=$2 and name=$3)
       on conflict (tenant_id, name) do nothing`,
      [`MOPA-${abbr}-${m.replace(/\s+/g, "")}`, tenantId, m, name, acct]
    );
  }
  await seedLending(client, tenantId, name);
  return { company: name, abbr, accounts: Object.keys(byLabel).length, cost_center: cc, warehouse: wh };
}
