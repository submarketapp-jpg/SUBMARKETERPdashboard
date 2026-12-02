// nav/index.ts — navigation model for the QuickBooks-style shell.
// Source of truth for the tree is the ACML (lib/nav.ts, mirrored 1:1 from
// "submarket sidebar.md"). This module:
//   • remaps every leaf href to the real /app routes (DocType list, custom
//     QuickBooks screen, report or tool),
//   • lays the ACML sections onto the icon rail (Home, Invest, Sell, Funding,
//     Lending, Manage, Customers, Accounting, Team) and moves Reports and
//     COMPANY Settings to the top rail, as asked,
//   • defines the "+" Create actions flyout (things a person can DO).
import { NAV_SECTIONS, type NavNode } from "@/lib/nav";

export type Node = { id: string; label: string; href?: string; children?: Node[]; count?: number };
export type Module = { key: string; label: string; icon: string; home: string; title: string; tree: Node[]; match: string[] };

export function slugOf(doctype: string) {
  return doctype.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
export function docHref(doctype: string, name?: string) {
  return `/app/${slugOf(doctype)}${name ? `/${encodeURIComponent(name)}` : ""}`;
}

const REPORT_BY_LABEL: Record<string, string> = {
  "General Ledger": "general-ledger", "Trial Balance": "trial-balance", "Trial Balance for Party": "customer-balance",
  "Profit and Loss": "profit-and-loss", "Balance Sheet": "balance-sheet", "Cash Flow": "cash-flow",
  "Accounts Receivable": "accounts-receivable", "Accounts Payable": "accounts-payable",
  "Accounts Receivable Summary": "customer-balance", "Accounts Payable Summary": "vendor-balance",
  "Sales Register": "sales-register", "Sales Analytics": "sales-by-item", "Gross Profit": "profit-and-loss",
  "Purchase Register": "purchase-register", "Purchase Analytics": "expenses-by-account", "Stock Balance": "stock-balance",
  "Loan Outstanding Report": "loan-portfolio", "Loan Repayment and Closure": "loan-portfolio", "Disbursement Analysis": "loan-portfolio",
  "Profitability Analysis": "profit-and-loss", "Consolidated Report": "balance-sheet", "Tax Summary": "profit-and-loss",
  "Monthly Operating Report": "profit-and-loss", Insights: "profit-and-loss", "Unpaid Expense Claim": "accounts-payable",
};

// Leaves that open a purpose-built QuickBooks screen instead of the generic list.
const SCREEN_BY_LABEL: Record<string, string> = {
  Banking: "/app/banking", Receipts: "/app/receipts", Reconcile: "/app/reconcile", Rules: "/app/bank-rules",
  "Chart of Accounts": "/app/chart-of-accounts", "Vendors/Supplier": "/app/vendors", Contractors: "/app/vendors?type=Contractor",
  Bills: "/app/bills", "Bill Payments": "/app/pay-bills", Invoices: "/app/invoices", Customers: "/app/customers",
  Estimates: "/app/estimates", "Map Dashboard": "/app/map", "Apply For a Loan": "/app/apply-loan", "Loan Dashboard": "/app/loan-dashboard",
  "Rehab Calculator": "/app/calculators?tab=rehab", "Amortization Schedule": "/app/calculators?tab=amortization",
  "Calculate APR": "/app/calculators?tab=apr", "Fully Amortized": "/app/calculators?tab=amortization", "Interest Only": "/app/calculators?tab=interest-only",
  "Calculate Yield": "/app/calculators?tab=yield", "Final Payment": "/app/calculators?tab=balloon", "Current Balance": "/app/calculators?tab=balance",
  "Eligible Lenders": "/app/supplier?supplier_group=Lenders", Courses: "/app/lms", "Tax Summary": "/app/reports/profit-and-loss",
  "Create Tax Return": "/app/reports/profit-and-loss", Users: "/app/settings/users", Print: "/app/doc-layouts", "Print Format": "/app/doc-layouts",
  "Underwriting Calculator": "/app/calculators?tab=flip", "Deal Scoring": "/app/calculators?tab=flip", "Equity & Yield": "/app/calculators?tab=rental",
  "DCF Valuation": "/app/calculators?tab=dcf", "Cash Flow Waterfall": "/app/calculators?tab=rental", Task: "/app/task-board",
  "Sell Property": "/app/item/new?item_type=property&item_group=Properties&stock_uom=Nos", Valuations: "/app/map?status=off_market",
};
const FIND_DEALS: Record<string, string> = {
  "On Market": "status=active", "Off Market": "status=off_market", "Pre-Foreclosure": "distress=pre_foreclosure", Vacant: "distress=vacant",
  "High Equity": "distress=high_equity", Auctions: "distress=auction", "Bank Owned": "distress=reo", Liens: "distress=lien",
  "New Distress": "distress=pre_foreclosure", "Matched Properties": "", "Price Drops": "distress=price_drop", Watchlist: "",
  "Auction Changes": "distress=auction", "All Statuses": "", "Nearby Properties": "", "Comp Map": "", Results: "", "Footprint Map": "",
  "Vacant / Occupied Units": "", "Distress Signals": "", "Eviction Docket": "distress=eviction", "Map Mechanics": "", "Thematic Choropleth": "",
  Sold: "status=sold", Dashboard: "",
};

function remap(label: string, href: string | undefined, path: string[]): string | undefined {
  if (SCREEN_BY_LABEL[label] && !(label === "Task" && !path.includes("Construction Project Management"))) return SCREEN_BY_LABEL[label];
  if (href === "/invest" || (label in FIND_DEALS && (href?.startsWith("/portal/screen/") || href === "/invest"))) {
    const q = FIND_DEALS[label];
    return `/app/map${q ? `?${q}` : ""}`;
  }
  if (path[0] === "Reports" || href === "/portal/accounts" || href === "/portal/sales") {
    const r = REPORT_BY_LABEL[label];
    if (r) return `/app/reports/${r}`;
    if (href?.startsWith("/doc/")) return remap(label, href, []);
    return `/app/reports?q=${encodeURIComponent(label)}`;
  }
  if (!href) return undefined;
  if (href.startsWith("/doc/")) {
    const [dt, q] = decodeURIComponent(href.slice(5)).split("?");
    return `/app/${slugOf(dt)}${q ? `?${q}` : ""}`;
  }
  if (href === "/underwriting") return "/app/calculators?tab=flip";
  if (href === "/sell") return "/app/item?item_type=property";
  if (href === "/portal/expenses") return "/app/expenses";
  if (href === "/portal/collections") return "/app/invoices?status=Overdue";
  if (href === "/portal/saved-searches") return "/app/map";
  if (href === "/") return "/app";
  if (href.startsWith("/portal/screen/")) {
    const id = href.slice("/portal/screen/".length);
    if (["loan-comparison", "origination", "rehab-calc"].includes(id)) return "/app/calculators";
    if (id === "loan-options") return "/app/apply-loan";
    if (id === "funding") return "/app/loan-application";
    if (id === "top-lenders") return "/app/supplier";
    if (id === "sales-channels") return "/app/sales-partner";
    return `/app/map`;
  }
  return href;
}

function convert(nodes: NavNode[], path: string[]): Node[] {
  return nodes.map((n, i) => {
    const p = [...path, n.label];
    const id = p.join(" › ") + (n.children?.length ? "" : `#${i}`);
    return {
      id,
      label: n.label,
      count: n.count,
      href: n.children?.length ? undefined : remap(n.label, n.href, p),
      children: n.children?.length ? convert(n.children, p) : undefined,
    };
  }).filter((n) => n.href || n.children?.length);
}

const section = (name: string) => NAV_SECTIONS.find((s) => s.name === name)?.children ?? [];
const tree = (name: string) => convert(section(name), [name]);

const financial = tree("Financial");
const accountingTree: Node[] = [
  { id: "acct-overview", label: "Accounting overview", href: "/app/accounting" },
  { id: "acct-expenses", label: "Expenses", href: "/app/expenses" },
  { id: "acct-sales", label: "Sales overview", href: "/app/invoices" },
  ...(financial[0]?.children ?? financial),
];
const team: Node[] = [
  { id: "Team › Learn", label: "Learn", children: tree("Learn") },
  { id: "Team › HR", label: "HR", children: tree("HR") },
  { id: "Team › Projects", label: "Projects & Tasks", children: [
    { id: "tp-board", label: "Task board", href: "/app/task-board" },
    { id: "tp-project", label: "Projects", href: "/app/project" },
    { id: "tp-task", label: "Tasks", href: "/app/task" },
    { id: "tp-timesheet", label: "Timesheets", href: "/app/timesheet" },
  ] },
];

const messages: Module = { key: "messages", label: "Messages", icon: "messages", home: "/app/messages", title: "Messages", match: ["/app/messages"], tree: [
  { id: "m-inbox", label: "Inbox", href: "/app/messages" },
  { id: "m-new", label: "New message", href: "/app/messages?new=1" },
  { id: "m-support", label: "Support tickets", href: "/app/hd-ticket" },
] };

export const MODULES: Module[] = [
  { key: "home", label: "Home", icon: "home", home: "/app", title: "Home", match: ["/app"], tree: [
    { id: "h-overview", label: "Business overview", href: "/app" },
    { id: "h-verify", label: "Verification", href: "/app/verify" },
    { id: "h-accounting", label: "Accounting overview", href: "/app/accounting" },
    { id: "h-map", label: "Property map", href: "/app/map" },
    { id: "h-buyoffers", label: "My offers", href: "/app/buy/offers" },
    { id: "h-loans", label: "Loan dashboard", href: "/app/loan-dashboard" },
    { id: "h-tasks", label: "Task board", href: "/app/task-board" },
    { id: "h-reports", label: "Reports", href: "/app/reports" },
  ] },
  messages,
  { key: "invest", label: "Invest", icon: "invest", home: "/app/map", title: "Investing", match: ["/app/map", "/app/opportunity", "/app/crm-lead", "/app/calculators"], tree: tree("Invest") },
  { key: "sell", label: "Sell", icon: "sell", home: "/app/item?item_type=property", title: "Sell", match: ["/app/quotation", "/app/sales-order"], tree: tree("Sell") },
  { key: "funding", label: "Funding", icon: "funding", home: "/app/apply-loan", title: "Funding", match: ["/app/apply-loan"], tree: tree("Funding") },
  { key: "lending", label: "Lending", icon: "lending", home: "/app/loan-dashboard", title: "Lending", match: ["/app/loan"], tree: tree("Lending") },
  { key: "manage", label: "Manage", icon: "manage", home: "/app/item?item_type=property", title: "Manage", match: ["/app/project", "/app/asset", "/app/contract"], tree: tree("Manage") },
  { key: "customers", label: "Customers", icon: "customers", home: "/app/customers", title: "Customer Management", match: ["/app/customers", "/app/customer", "/app/crm-", "/app/contact", "/app/hd-"], tree: tree("Customer Management") },
  { key: "accounting", label: "Accounting", icon: "accounting", home: "/app/accounting", title: "Accounting", match: ["/app/accounting", "/app/invoices", "/app/bills", "/app/expenses", "/app/banking", "/app/chart-of-accounts", "/app/vendors", "/app/estimates", "/app/receipts", "/app/reconcile", "/app/bank-rules", "/app/pay-bills", "/app/sales-invoice", "/app/purchase-invoice", "/app/payment-entry", "/app/journal-entry", "/app/account", "/app/supplier", "/app/item"], tree: accountingTree },
  { key: "team", label: "Team", icon: "team", home: "/app/employee", title: "Team", match: ["/app/employee", "/app/lms", "/app/task-board", "/app/leave", "/app/salary", "/app/job-"], tree: team },
];

// ── Homeowner (buyer / seller) portal ─────────────────────────────────
// The tree the person asked for, exactly:
//   Sell ├ Home Sale (Sell Property; Condition Assessments → Documents → Photos, Video)
//        ├ Market (Valuations, Offer on Your Home, Counter Offer, Scheduled Closings,
//        │         Deal Management → Contracts, Contingencies, Pending, Closed)
//        └ Buy (settings, upgrade)
// Every leaf is a DocType-backed screen: the property is an Item
// (item_type=property), offers are Quotations, deals are Contracts with
// their fulfilment checklist as contingencies, files are File attachments.
export const HOMEOWNER_MODULES: Module[] = [
  { key: "home", label: "Home", icon: "home", home: "/app", title: "Home", match: ["/app"], tree: [
    { id: "ho-overview", label: "Overview", href: "/app" },
    { id: "ho-verify", label: "Verification", href: "/app/verify" },
    { id: "ho-map", label: "Property map", href: "/app/map" },
  ] },
  messages,
  { key: "sell", label: "Sell", icon: "sell", home: "/app/sell", title: "Sell", match: ["/app/sell"], tree: [
    { id: "ho-sale", label: "Home Sale", children: [
      { id: "ho-sell-property", label: "Sell Property", href: "/app/sell" },
      { id: "ho-condition", label: "Condition Assessments", children: [
        { id: "ho-documents", label: "Documents", children: [
          { id: "ho-photos", label: "Photos", href: "/app/sell/photos" },
          { id: "ho-video", label: "Video", href: "/app/sell/video" },
          { id: "ho-docs-all", label: "All documents", href: "/app/sell/documents" },
        ] },
        { id: "ho-checklist", label: "Condition checklist", href: "/app/sell/condition" },
      ] },
    ] },
    { id: "ho-market", label: "Market", children: [
      { id: "ho-valuations", label: "Valuations", href: "/app/sell/valuation" },
      { id: "ho-offers", label: "Offer on Your Home", href: "/app/sell/offers" },
      { id: "ho-counter", label: "Counter Offer", href: "/app/sell/offers?tab=countered" },
      { id: "ho-closings", label: "Scheduled Closings", href: "/app/sell/closing" },
      { id: "ho-deals", label: "Deal Management", children: [
        { id: "ho-contracts", label: "Contracts", href: "/app/sell/deals" },
        { id: "ho-contingencies", label: "Contingencies", href: "/app/sell/deals?tab=contingencies" },
        { id: "ho-pending", label: "Pending", href: "/app/sell/deals?tab=pending" },
        { id: "ho-closed", label: "Closed", href: "/app/sell/deals?tab=closed" },
      ] },
    ] },
  ] },
  { key: "buy", label: "Buy", icon: "buy", home: "/app/map", title: "Buy", match: ["/app/buy"], tree: [
    { id: "ho-search", label: "Homes for sale", href: "/app/map?listed=1" },
    { id: "ho-buyoffers", label: "My offers", href: "/app/buy/offers" },
    { id: "ho-preapproval", label: "Get pre-approved", href: "/app/apply-loan" },
    { id: "ho-afford", label: "Affordability calculator", href: "/app/calculators?tab=amortization" },
    { id: "ho-settings", label: "Settings", href: "/app/settings/account" },
    { id: "ho-upgrade", label: "Upgrade", href: "/app/settings/upgrade" },
  ] },
];

export function modulesFor(persona: string | undefined): Module[] {
  return persona === "homeowner" ? HOMEOWNER_MODULES : MODULES;
}

export const REPORTS_TREE: Node[] = tree("Reports");
export const SETTINGS_TREE: Node[] = tree("COMPANY Settings").map((n) =>
  n.label === "Company"
    ? { ...n, children: [{ id: "set-company-info", label: "Company setup", href: "/app/setup" }, { id: "set-users", label: "Manage users", href: "/app/settings/users" }, ...(n.children ?? []).filter((c) => c.label !== "Home" && c.label !== "Users")] }
    : n
);

export type CreateAction = { label: string; href: string };
export const CREATE_ACTIONS: { group: string; items: CreateAction[] }[] = [
  { group: "Customers", items: [
    { label: "Invoice", href: "/app/sales-invoice/new" },
    { label: "Receive payment", href: "/app/payment-entry/new?kind=receive" },
    { label: "Estimate", href: "/app/quotation/new" },
    { label: "Sales receipt", href: "/app/sales-invoice/new?kind=receipt" },
    { label: "Credit memo", href: "/app/sales-invoice/new?is_return=1" },
    { label: "Add customer", href: "/app/customer/new" },
  ] },
  { group: "Vendors", items: [
    { label: "Record expense", href: "/app/purchase-invoice/new?kind=expense" },
    { label: "Write check", href: "/app/purchase-invoice/new?kind=check" },
    { label: "Bill", href: "/app/purchase-invoice/new" },
    { label: "Pay bills", href: "/app/pay-bills" },
    { label: "Purchase order", href: "/app/purchase-order/new" },
    { label: "Add vendor", href: "/app/supplier/new" },
  ] },
  { group: "Real estate", items: [
    { label: "Search properties", href: "/app/map" },
    { label: "Add property", href: "/app/item/new?item_type=property&item_group=Properties&stock_uom=Nos" },
    { label: "New deal", href: "/app/opportunity/new" },
    { label: "New lead", href: "/app/crm-lead/new" },
    { label: "Make an offer", href: "/app/quotation/new" },
    { label: "Run deal analysis", href: "/app/calculators?tab=flip" },
  ] },
  { group: "Lending", items: [
    { label: "Apply for loan", href: "/app/apply-loan" },
    { label: "Verify identity (KYC)", href: "/app/verify" },
    { label: "Loan application", href: "/app/loan-application/new" },
    { label: "New loan", href: "/app/loan/new" },
    { label: "Disburse loan", href: "/app/loan-disbursement/new" },
    { label: "Record repayment", href: "/app/loan-repayment/new" },
  ] },
  { group: "Banking & other", items: [
    { label: "Bank deposit", href: "/app/journal-entry/new?kind=deposit" },
    { label: "Transfer", href: "/app/journal-entry/new?kind=transfer" },
    { label: "Journal entry", href: "/app/journal-entry/new" },
    { label: "Product or service", href: "/app/item/new" },
    { label: "Stock entry", href: "/app/stock-entry/new" },
  ] },
  { group: "Team", items: [
    { label: "Add a user", href: "/app/settings/users?invite=1" },
    { label: "Add employee", href: "/app/employee/new" },
    { label: "Expense claim", href: "/app/expense-claim/new" },
    { label: "Task", href: "/app/task/new" },
    { label: "Project", href: "/app/project/new" },
    { label: "Support ticket", href: "/app/hd-ticket/new" },
  ] },
];

export const HOMEOWNER_CREATE: { group: string; items: CreateAction[] }[] = [
  { group: "Sell my home", items: [
    { label: "Add my property", href: "/app/sell?add=1" },
    { label: "Upload photos", href: "/app/sell/photos" },
    { label: "Upload documents", href: "/app/sell/documents" },
    { label: "Request a valuation", href: "/app/sell/valuation" },
  ] },
  { group: "Buy", items: [
    { label: "Search properties", href: "/app/map" },
    { label: "Apply for loan", href: "/app/apply-loan" },
  ] },
  { group: "Account", items: [
    { label: "Verify identity", href: "/app/verify" },
    { label: "New message", href: "/app/messages?new=1" },
    { label: "Upgrade to investor tools", href: "/app/settings/upgrade" },
  ] },
];

export function flatten(nodes: Node[], out: Node[] = []): Node[] {
  for (const n of nodes) {
    if (n.href) out.push(n);
    if (n.children) flatten(n.children, out);
  }
  return out;
}

export function moduleFor(pathname: string, modules: Module[] = MODULES): Module {
  let best: Module = modules[0];
  let bestLen = 0;
  for (const m of modules) {
    for (const leaf of flatten(m.tree)) {
      const p = leaf.href!.split("?")[0];
      if (p !== "/app" && (pathname === p || pathname.startsWith(p + "/")) && p.length > bestLen) {
        best = m;
        bestLen = p.length;
      }
    }
    // An explicit module match wins ties with a tree leaf of another module
    // (e.g. Payment Entry lives in both Manage and Accounting trees).
    for (const p of m.match) if (p !== "/app" && pathname.startsWith(p) && p.length + 0.5 > bestLen) {
      best = m;
      bestLen = p.length + 0.5;
    }
  }
  return best;
}
