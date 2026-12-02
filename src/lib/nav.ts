// lib/nav.ts — the sidebar tree, mirrored 1:1 from Sunny's ACML
// (upload/submarket sidebar.md). NOTHING is deleted, nothing is hidden and
// no node is invented: every group and every leaf of the ACML is here, in
// ACML order, under its ACML parent. Href policy — a leaf opens:
//   • /doc/<DocType> when the ACML label IS a DocType (exact name),
//   • the live app route when the screen has one (Map Dashboard → /invest),
//   • /portal/screen/<id> — Sunny's own portal-screen registry — otherwise.
// Sunny's renames are honored 1:1 with the DocTypes kept exactly as they
// were underneath — the Financial section is the Accounting tree (Bank /
// Expense / Sales / Customer Transactions, Business Tax, Budgeting,
// Inventory [was Stock], Assets), every leaf still opening the same
// DocType screen it always opened.
// FUNDING and LENDING are two different things and are NOT connected:
// Funding = receiving money (the borrower's financing portal screens),
// Lending = giving money (the loan desk DocTypes). No Funding leaf opens a
// loan-desk DocType and no Lending leaf opens a borrower screen.
export type NavNode = { label: string; href?: string; children?: NavNode[]; count?: number };
export type NavSection = { name: string; icon: string; children: NavNode[] };
export const NAV_SECTIONS: NavSection[] = [
  { name: "Messages", icon: "MS", children: [] },
  { name: "Invest", icon: "IN", children: [
      { label: "Real Estate", children: [
        { label: "Map Dashboard", href: "/invest" },
        { label: "Find Deals", children: [
          { label: "On Market", href: "/portal/screen/on-market" },
          { label: "Off Market", href: "/portal/screen/off-market" },
          { label: "Pre-Foreclosure", href: "/portal/screen/pre-foreclosure" },
          { label: "Vacant", href: "/portal/screen/vacant" },
          { label: "High Equity", href: "/portal/screen/high-equity" },
          { label: "Auctions", href: "/portal/screen/auctions" },
          { label: "Bank Owned", href: "/portal/screen/bank-owned" },
          { label: "Liens", href: "/portal/screen/liens" },
        ]},
        { label: "Map & Analytics", children: [
          { label: "Map Mechanics", href: "/portal/screen/map-mechanics" },
          { label: "Thematic Choropleth", href: "/portal/screen/choropleth" },
          { label: "Analytics Rollups", href: "/portal/screen/analytics-drop" },
        ]},
        { label: "Results", children: [
          { label: "Results", href: "/portal/screen/results" },
          { label: "Investor Insights", href: "/portal/screen/insights" },
          { label: "Comp Map", href: "/portal/screen/comp-map" },
          { label: "Nearby Properties", href: "/portal/screen/nearby" },
          { label: "Best Property Data", href: "/portal/screen/best-data" },
          { label: "Market Toggles", href: "/portal/screen/market-toggles" },
        ]},
        { label: "Property Intelligence", children: [
          { label: "Appraiser AI", children: [
            { label: "Property Comps", href: "/doc/Item Price" },
            { label: "Deal Scoring", href: "/underwriting" },
          ]},
          { label: "Enrichment", children: [
            { label: "Skip Tracing", href: "/doc/Customer" },
            { label: "Owners Drawer", href: "/doc/Item" },
            { label: "Entity Resolution", href: "/doc/Customer" },
            { label: "Distress Signals", href: "/invest" },
            { label: "Eviction Docket", href: "/invest" },
            { label: "Vision Enrichment", href: "/doc/Item" },
            { label: "Transaction History", href: "/doc/Item" },
          ]},
          { label: "Deal Management", children: [
            { label: "Pipeline", children: [
              { label: "Deal Flow", href: "/doc/Opportunity?view=kanban" },
              { label: "Leads & Lists", children: [
                { label: "Lead Pipeline", href: "/doc/CRM Lead?view=kanban" },
                { label: "Saved Searches", href: "/portal/saved-searches" },
              ]},
              { label: "List Pipeline", children: [
                { label: "Collaborations", href: "/doc/Opportunity" },
              ]},
            ]},
            { label: "Property matches", children: [
              { label: "Sold", href: "/invest" },
              { label: "Pending", href: "/doc/Opportunity" },
            ]},
            { label: "Closed", href: "/doc/Opportunity" },
          ]},
        ]},
        { label: "Deal alerts", children: [
          { label: "Matched Properties", href: "/invest" },
          { label: "Deal Metrics", href: "/underwriting" },
          { label: "Assumption Inputs", href: "/underwriting" },
          { label: "Underwriting Calculator", href: "/underwriting" },
          { label: "Price Drops", href: "/invest" },
          { label: "Watchlist", href: "/invest" },
          { label: "New Distress", href: "/invest" },
          { label: "Auction Changes", href: "/invest" },
          { label: "All Statuses", href: "/invest" },
          { label: "Scoring", children: [
            { label: "BuyAbility / Motivation", href: "/underwriting" },
            { label: "Equity & Yield", href: "/underwriting" },
            { label: "Variance Engine", href: "/underwriting" },
          ]},
        ]},
        { label: "Modeling", children: [
          { label: "DCF Valuation", href: "/underwriting" },
          { label: "Scenario Modeling", href: "/underwriting" },
          { label: "Cash Flow Waterfall", href: "/underwriting" },
          { label: "Monte Carlo", href: "/underwriting" },
          { label: "Credit & Transition", href: "/underwriting" },
          { label: "Liquidity & Velocity", href: "/underwriting" },
          { label: "Tax Optimization", href: "/underwriting" },
          { label: "Mark-to-Market", href: "/underwriting" },
        ]},
        { label: "Tools", children: [] },
        { label: "Playbooks", children: [
          { label: "Wholesaling", href: "/doc/LMS Course" },
          { label: "Long Term Rental", href: "/doc/LMS Course" },
          { label: "Multifamily Investing", href: "/doc/LMS Course" },
          { label: "Fix & Flip", href: "/doc/LMS Course" },
          { label: "Subject-To", href: "/doc/LMS Course" },
          { label: "BRRRR", href: "/doc/LMS Course" },
          { label: "Short Term Rental", href: "/doc/LMS Course" },
        ]},
      ]},
  ] },
  { name: "Sell", icon: "SE", children: [
      { label: "Home Sale", children: [
        { label: "Sell Property", href: "/sell" },
        { label: "Condition Assessments", children: [
          { label: "Documents", href: "/sell" },
          { label: "Photos", href: "/sell" },
          { label: "Video", href: "/doc/Video" },
        ]},
      ]},
      { label: "Market", children: [
        { label: "Valuations", href: "/doc/Item Price" },
        { label: "Offer on Your Home", href: "/doc/Quotation" },
        { label: "Counter Offer", href: "/doc/Quotation" },
        { label: "Scheduled Closings", href: "/doc/Sales Order" },
        { label: "Deal Management", children: [
          { label: "Contracts", href: "/doc/Sales Order" },
          { label: "Contingencies", href: "/doc/Sales Order" },
          { label: "Pending", href: "/doc/Sales Order" },
          { label: "Closed", href: "/doc/Sales Order" },
        ]},
      ]},
      { label: "Buy", children: [] },
  ] },
  { name: "Funding", icon: "FU", children: [
      { label: "My Funding", children: [
        { label: "Apply For a Loan", href: "/portal/screen/loan-options" },
        { label: "Eligible Lenders", href: "/portal/screen/top-lenders" },
        { label: "Rehab Calculator", href: "/portal/screen/rehab-calc" },
        { label: "Financial Calculator", children: [
          { label: "Amortization Schedule", href: "/portal/screen/loan-comparison" },
          { label: "Calculate APR", href: "/portal/screen/loan-comparison" },
          { label: "Fully Amortized", href: "/portal/screen/loan-comparison" },
          { label: "Interest Only", href: "/portal/screen/loan-comparison" },
          { label: "Calculate Yield", href: "/portal/screen/loan-comparison" },
          { label: "Final Payment", href: "/portal/screen/loan-comparison" },
          { label: "Current Balance", href: "/portal/screen/loan-comparison" },
          { label: "Negotiate Loan", children: [
            { label: "Loan Type", children: [
              { label: "Fully Amortized", href: "/portal/screen/origination" },
              { label: "Interest Only", href: "/portal/screen/origination" },
              { label: "Other", href: "/portal/screen/origination" },
              { label: "Odd First Payment", href: "/portal/screen/origination" },
            ]},
            { label: "Inputs", children: [
              { label: "Net Loan", href: "/portal/screen/origination" },
              { label: "Commission", href: "/portal/screen/origination" },
              { label: "Prepaid Finance Chgs", href: "/portal/screen/origination" },
              { label: "Odd Days Interest", href: "/portal/screen/origination" },
            ]},
          ]},
        ]},
      ]},
      { label: "Funding Loans", children: [
        { label: "Loans", children: [
          { label: "All Loans", href: "/portal/screen/funding" },
          { label: "Conventional", href: "/portal/screen/funding" },
          { label: "Commercial", href: "/portal/screen/funding" },
          { label: "Construction", href: "/portal/screen/funding" },
          { label: "Lines of Credit", href: "/portal/screen/funding" },
          { label: "Other", href: "/portal/screen/funding" },
        ]},
      ]},
  ] },
  { name: "Lending", icon: "LN", children: [
      { label: "Loan Dashboard", href: "/doc/Loan" },
      { label: "Loan Application", href: "/doc/Loan%20Application" },
      { label: "Loan Product", href: "/doc/Loan%20Product" },
      { label: "Loan Security Type", href: "/doc/Loan%20Security%20Type" },
      { label: "Loan Security Assignment", href: "/doc/Loan%20Security%20Assignment" },
      { label: "Loan Security", href: "/doc/Loan%20Security" },
      { label: "Loan Security Price", href: "/doc/Loan%20Security%20Price" },
      { label: "Loan Security Shortfall", href: "/doc/Loan%20Security%20Shortfall" },
      { label: "Loan Disbursement", href: "/doc/Loan%20Disbursement" },
      { label: "Loan Interest Accrual", href: "/doc/Loan%20Interest%20Accrual" },
      { label: "Process Loan Interest Accrual", href: "/doc/Process%20Loan%20Interest%20Accrual" },
      { label: "Process Loan Security Shortfall", href: "/doc/Process%20Loan%20Security%20Shortfall" },
      { label: "Loan Security Release", href: "/doc/Loan%20Security%20Release" },
      { label: "Sanctioned Loan Amount", href: "/doc/Sanctioned%20Loan%20Amount" },
      { label: "Loan Write Off", href: "/doc/Loan%20Write%20Off" },
      { label: "Loan", href: "/doc/Loan" },
      { label: "Collections & Dunning", children: [
        { label: "Collection Case", href: "/doc/Collection%20Case" },
        { label: "Collection Case Log", href: "/doc/Collection%20Case%20Log" },
        { label: "Collection Activity", href: "/doc/Collection%20Activity" },
        { label: "Process Collection Dunning", href: "/doc/Process%20Collection%20Dunning" },
        { label: "Dunning Rule", href: "/doc/Dunning%20Rule" },
      ]},
      { label: "Repayments & Restructuring", children: [
        { label: "Promise to Pay", href: "/doc/Promise%20to%20Pay" },
        { label: "Loan Installment Skip Request", href: "/doc/Loan%20Installment%20Skip%20Request" },
        { label: "Loan Skipped Installment", href: "/doc/Loan%20Skipped%20Installment" },
        { label: "Loan Restructure Charges", href: "/doc/Loan%20Restructure%20Charges" },
        { label: "Bulk Repayment Log", href: "/doc/Bulk%20Repayment%20Log" },
        { label: "Loan Repayment Repost Cancel Detail", href: "/doc/Loan%20Repayment%20Repost%20Cancel%20Detail" },
      ]},
      { label: "Accounting & Processing", children: [
        { label: "Process Loan Accounting", href: "/doc/Process%20Loan%20Accounting" },
        { label: "Process Loan Accounting Detail", href: "/doc/Process%20Loan%20Accounting%20Detail" },
        { label: "Process Loan Statement of Accounts", href: "/doc/Process%20Loan%20Statement%20of%20Accounts" },
        { label: "Process Loan Statement of Accounts Applicant", href: "/doc/Process%20Loan%20Statement%20of%20Accounts%20Applicant" },
        { label: "Loan Accrual Repost", href: "/doc/Loan%20Accrual%20Repost" },
        { label: "Loan Accrual Repost Detail", href: "/doc/Loan%20Accrual%20Repost%20Detail" },
      ]},
  ] },
  { name: "Manage", icon: "MG", children: [
      { label: "Property Management", children: [
        { label: "Dashboard", href: "/invest" },
        { label: "Properties", href: "/doc/Item" },
        { label: "Marketing", href: "/invest" },
        { label: "Documents", href: "/doc/Item" },
        { label: "Expenses", href: "/portal/expenses" },
        { label: "Payments", href: "/doc/Payment Entry" },
        { label: "Maintenance", href: "/doc/HD Ticket" },
        { label: "Lease Profiles", href: "/doc/Contract" },
        { label: "Condition Reports", href: "/sell" },
        { label: "Home Guide", href: "/doc/Item" },
        { label: "Docs & E-Sign", href: "/doc/Contract" },
        { label: "Renters", children: [
          { label: "Screen a Tenant", href: "/doc/Customer" },
          { label: "Invite to Apply", href: "/doc/Customer" },
          { label: "Get a Lease Agreement", href: "/doc/Contract" },
          { label: "Build a Lease Addendum", href: "/doc/Contract" },
          { label: "E-Sign a Document", href: "/doc/Contract" },
          { label: "Get Landlord Forms", href: "/doc/Contract" },
          { label: "Add an Expense", href: "/doc/Expense Claim" },
        ]},
        { label: "Leads", href: "/doc/CRM Lead" },
        { label: "Applicants", href: "/doc/Customer" },
        { label: "Tenants", href: "/doc/Customer" },
        { label: "Finances", children: [
          { label: "Insights", href: "/portal/accounts" },
          { label: "Transactions", href: "/doc/Journal Entry" },
        ]},
        { label: "Portfolio & Assets", children: [
          { label: "Portfolio Dashboard", href: "/" },
          { label: "Distributions", href: "/doc/Payment Entry" },
          { label: "Earnings Trend", href: "/" },
          { label: "Performance", children: [
            { label: "Performance Workbook", href: "/" },
            { label: "Monthly Operating Report", href: "/portal/accounts" },
            { label: "Footprint Map", href: "/invest" },
          ]},
          { label: "Asset Detail", children: [
            { label: "Asset Detail Workbench", href: "/doc/Asset" },
            { label: "Rent Collected", href: "/portal/collections" },
            { label: "Vacant / Occupied Units", href: "/invest" },
            { label: "Service Requests", href: "/doc/HD Ticket" },
          ]},
        ]},
      ]},
      { label: "Construction Project Management", children: [
        { label: "Dashboard", href: "/doc/Project" },
        { label: "Project", href: "/doc/Project" },
        { label: "Task", href: "/doc/Task" },
        { label: "Timesheet", href: "/doc/Timesheet" },
        { label: "Takeoff Creator", href: "/doc/BOM" },
        { label: "BOM", href: "/doc/BOM" },
        { label: "Project Plan", href: "/doc/Project" },
        { label: "Work Order", href: "/doc/Work%20Order" },
        { label: "Job Card", href: "/doc/Job%20Card" },
        { label: "Stock Entry", href: "/doc/Stock%20Entry" },
        { label: "Construction Reports", children: [
          { label: "Production Analytics", href: "/doc/Project" },
          { label: "Work Order Summary", href: "/doc/Work Order" },
          { label: "Job Card Summary", href: "/doc/Job Card" },
          { label: "Production Planning Report", href: "/doc/Work Order" },
          { label: "Material Requirements Planning", href: "/doc/BOM" },
        ]},
        { label: "Subcontracting", children: [
          { label: "Subcontracting Order", href: "/doc/Subcontracting%20Order" },
          { label: "Subcontracting Receipt", href: "/doc/Subcontracting%20Receipt" },
          { label: "Subcontracting BOM", href: "/doc/Subcontracting%20BOM" },
          { label: "Subcontracting Inward Order", href: "/doc/Subcontracting%20Inward%20Order" },
          { label: "Inward Order Summary", href: "/doc/Subcontracting Inward Order" },
          { label: "Raw Materials To Be Received", href: "/doc/Purchase Receipt" },
          { label: "Items To Be Delivered", href: "/doc/Delivery Note" },
        ]},
        { label: "Tools", children: [
          { label: "BOM Update Tool", href: "/doc/BOM%20Update%20Tool" },
          { label: "Downtime Entry", href: "/doc/Downtime%20Entry" },
        ]},
        { label: "Construction", children: [
          { label: "Workstation", href: "/doc/Workstation" },
          { label: "Operation", href: "/doc/Operation" },
          { label: "Routing", href: "/doc/Routing" },
          { label: "Plant Floor", href: "/doc/Plant%20Floor" },
          { label: "Manufacturing", href: "/doc/BOM" },
        ]},
      ]},
  ] },
  { name: "Customer Management", icon: "CM", children: [
      { label: "CRM", children: [
        { label: "Notifications", href: "/doc/Communication", count: 78 },
        { label: "Dashboard", href: "/doc/CRM Lead" },
        { label: "Leads", href: "/doc/CRM Lead" },
        { label: "Deals", href: "/doc/CRM Deal" },
        { label: "Contacts", href: "/doc/Contact" },
        { label: "Organizations", href: "/doc/Customer" },
        { label: "Notes", href: "/doc/CRM Note" },
        { label: "Tasks", href: "/doc/Task" },
        { label: "Call Logs", href: "/doc/Call Log" },
        { label: "Offers", href: "/doc/Quotation" },
        { label: "Contracts", href: "/doc/Contract" },
        { label: "Buyers & Investors", href: "/doc/Customer" },
        { label: "Sellers & Vendors", href: "/doc/Supplier" },
        { label: "Leads & Lists", children: [
          { label: "Lead Pipeline", href: "/doc/CRM Lead?view=kanban" },
          { label: "Saved Searches", href: "/portal/saved-searches" },
          { label: "List Pipeline", href: "/doc/CRM Lead" },
        ]},
        { label: "Tasks", children: [
          { label: "Team Collaboration", href: "/doc/Task" },
          { label: "Pinned Views", href: "/portal/saved-searches" },
          { label: "Leads to nurture", href: "/doc/CRM Lead" },
          { label: "Won deals", href: "/doc/CRM Deal" },
          { label: "Lost deals", href: "/doc/CRM Deal" },
        ]},
      ]},
      { label: "Support", children: [
        { label: "Home", href: "/doc/HD Ticket" },
        { label: "Dashboard", href: "/doc/HD Ticket" },
        { label: "Tickets", children: [
          { label: "Activity", href: "/doc/HD Ticket" },
          { label: "Emails", href: "/doc/Communication" },
          { label: "Comments", href: "/doc/Communication" },
          { label: "Analytics", href: "/" },
        ]},
        { label: "Knowledge Base", href: "/doc/Help Article" },
        { label: "Customers", href: "/doc/Customer" },
        { label: "Contacts", href: "/doc/Contact" },
        { label: "Public Views", children: [
          { label: "My Feedback", href: "/doc/HD Ticket" },
          { label: "Pending Tickets", href: "/doc/HD Ticket" },
          { label: "Recently Assigned Tickets", href: "/doc/HD Ticket" },
          { label: "SLA Alerts", href: "/doc/HD Ticket" },
        ]},
      ]},
  ] },
  { name: "Financial", icon: "FI", children: [
      { label: "Accounting", children: [
        { label: "Bank Transactions", children: [
          { label: "Banking", href: "/doc/Bank%20Account" },
          { label: "Bank Account", href: "/doc/Bank%20Account" },
          { label: "Receipts", href: "/doc/Payment%20Entry" },
          { label: "Reconcile", href: "/doc/Bank%20Reconciliation%20Tool" },
          { label: "Rules", href: "/doc/Bank%20Transaction%20Rule" },
          { label: "Chart of Accounts", href: "/doc/Account" },
          { label: "Journal Entry", href: "/doc/Journal%20Entry" },
          { label: "Bank Clearance", href: "/doc/Bank%20Clearance" },
        ]},
        { label: "Expense Transactions", children: [
          { label: "Vendors/Supplier", href: "/doc/Supplier" },
          { label: "Bills", href: "/doc/Purchase%20Invoice" },
          { label: "Bill Payments", href: "/doc/Payment%20Entry" },
          { label: "Contractors", href: "/doc/Supplier" },
          { label: "Purchase Invoice", href: "/doc/Purchase%20Invoice" },
          { label: "Material Request", href: "/doc/Material%20Request" },
          { label: "Request for Quotation", href: "/doc/Request%20for%20Quotation" },
          { label: "Supplier Quotation", href: "/doc/Supplier%20Quotation" },
          { label: "Purchase Order", href: "/doc/Purchase%20Order" },
          { label: "Purchase Receipt", href: "/doc/Purchase%20Receipt" },
        ]},
        { label: "Sales Transactions", children: [
          { label: "Invoices", href: "/doc/Sales%20Invoice" },
          { label: "Payment Links", href: "/doc/Payment%20Request" },
          { label: "Sales Channels", href: "/portal/screen/sales-channels" },
          { label: "Products & Services", children: [
            { label: "Sales Order", href: "/doc/Sales%20Order" },
            { label: "Payment Entry", href: "/doc/Payment%20Entry" },
            { label: "Items", children: [
              { label: "Item", href: "/doc/Item" },
              { label: "Item Group", href: "/doc/Item%20Group" },
              { label: "Price List", href: "/doc/Price%20List" },
              { label: "Pricing Rule", href: "/doc/Pricing%20Rule" },
            ]},
            { label: "POS", children: [
              { label: "POS Profile", href: "/doc/POS%20Profile" },
              { label: "POS Invoice", href: "/doc/POS%20Invoice" },
              { label: "POS", href: "/doc/POS%20Settings" },
            ]},
          ]},
        ]},
        { label: "Customer Transactions", children: [
          { label: "Customers", href: "/doc/Customer" },
          { label: "Estimates", href: "/doc/Quotation" },
          { label: "Delivery Note", href: "/doc/Delivery%20Note" },
        ]},
        { label: "Business Tax", children: [
          { label: "Create Tax Return", href: "/portal/screen/create-tax-return" },
          { label: "Tax Summary", href: "/portal/screen/tax-summary" },
          { label: "Year End Filing", href: "/doc/Period%20Closing%20Voucher" },
          { label: "Sales Tax", children: [
            { label: "Sales Tax Template", href: "/doc/Sales%20Taxes%20and%20Charges%20Template" },
            { label: "Purchase Tax Template", href: "/doc/Purchase%20Taxes%20and%20Charges%20Template" },
            { label: "Item Tax Template", href: "/doc/Item%20Tax%20Template" },
            { label: "Tax Rule", href: "/doc/Tax%20Rule" },
            { label: "Tax Withholding Categories", href: "/doc/Tax%20Withholding%20Category" },
          ]},
        ]},
        { label: "Budgeting", children: [
          { label: "Budget", href: "/doc/Budget" },
          { label: "Cost Center Allocation", href: "/doc/Cost%20Center%20Allocation" },
          { label: "Monthly Distribution", href: "/doc/Monthly%20Distribution" },
          { label: "Budget Variance", href: "/doc/Budget" },
        ]},
        { label: "Inventory", children: [
          { label: "Home", href: "/doc/Item" },
          { label: "Dashboard", href: "/doc/Item" },
          { label: "Item", href: "/doc/Item" },
          { label: "Warehouse", href: "/doc/Warehouse" },
          { label: "Material Request", href: "/doc/Material%20Request" },
          { label: "Stock Entry", href: "/doc/Stock%20Entry" },
          { label: "Stock Reconciliation", href: "/doc/Stock%20Reconciliation" },
          { label: "Purchase Receipt", href: "/doc/Purchase%20Receipt" },
          { label: "Delivery Note", href: "/doc/Delivery%20Note" },
          { label: "Tools", children: [
            { label: "Pick List", href: "/doc/Pick%20List" },
            { label: "Landed Cost Voucher", href: "/doc/Landed%20Cost%20Voucher" },
            { label: "Quality Inspection", href: "/doc/Quality%20Inspection" },
            { label: "Packing Slip", href: "/doc/Packing%20Slip" },
          ]},
          { label: "Serial & Batch", children: [
            { label: "Serial No", href: "/doc/Serial%20No" },
            { label: "Batch No", href: "/doc/Batch" },
            { label: "Serial and Batch Bundle", href: "/doc/Serial%20and%20Batch%20Bundle" },
          ]},
        ]},
        { label: "Assets", children: [
          { label: "Home", href: "/doc/Asset" },
          { label: "Dashboard", href: "/doc/Asset" },
          { label: "Asset", href: "/doc/Asset" },
          { label: "Depreciation Schedule", href: "/doc/Depreciation%20Schedule" },
          { label: "Asset Movement", href: "/doc/Asset%20Movement" },
          { label: "Fixed Asset Register", href: "/doc/Asset" },
          { label: "Value Changes", children: [
            { label: "Asset Capitalization", href: "/doc/Asset%20Capitalization" },
            { label: "Asset Value Adjustment", href: "/doc/Asset%20Value%20Adjustment" },
          ]},
          { label: "Maintenance", children: [
            { label: "Asset Maintenance", href: "/doc/Asset%20Maintenance" },
            { label: "Asset Maintenance Log", href: "/doc/Asset%20Maintenance%20Log" },
            { label: "Asset Repair", href: "/doc/Asset%20Repair" },
            { label: "Asset Maintenance Team", href: "/doc/Asset%20Maintenance%20Team" },
          ]},
        ]},
      ]},
  ] },
  { name: "Team", icon: "TE", children: [] },
  { name: "Learn", icon: "LR", children: [
      { label: "Courses", href: "/doc/LMS Course" },
      { label: "Programs", href: "/doc/LMS Program" },
      { label: "Batches", href: "/doc/LMS Batch" },
      { label: "Certifications", href: "/doc/LMS Certificate" },
      { label: "Jobs", href: "/doc/Job Opening" },
      { label: "Statistics", href: "/" },
  ] },
  { name: "HR", icon: "HR", children: [
      { label: "Shift & Attendance", children: [
        { label: "Home", href: "/doc/Attendance" },
        { label: "Dashboard", href: "/doc/Attendance" },
        { label: "Roster", href: "/doc/Attendance" },
        { label: "Attendance", children: [
          { label: "Employee Checkin", href: "/doc/Employee%20Checkin" },
          { label: "Attendance", href: "/doc/Attendance" },
          { label: "Employee Attendance Tool", href: "/doc/Employee%20Attendance%20Tool" },
          { label: "Attendance Request", href: "/doc/Attendance%20Request" },
        ]},
        { label: "Shift Assignments", children: [
          { label: "Shift Assignment", href: "/doc/Shift%20Assignment" },
          { label: "Shift Schedule Assignment", href: "/doc/Shift%20Schedule%20Assignment" },
          { label: "Shift Assignment Tool", href: "/doc/Shift%20Assignment%20Tool" },
          { label: "Shift Request", href: "/doc/Shift%20Request" },
        ]},
        { label: "Shift", children: [
          { label: "Shift Location", href: "/doc/Shift%20Location" },
          { label: "Shift Type", href: "/doc/Shift%20Type" },
          { label: "Shift Schedule", href: "/doc/Shift%20Schedule" },
        ]},
        { label: "Timesheets", children: [
          { label: "Activity Type", href: "/doc/Activity%20Type" },
          { label: "Timesheet", href: "/doc/Timesheet" },
        ]},
        { label: "Overtime", children: [
          { label: "Overtime Type", href: "/doc/Overtime%20Type" },
          { label: "Overtime Slip", href: "/doc/Overtime%20Slip" },
        ]},
      ]},
      { label: "Leaves", children: [
        { label: "Home", href: "/doc/Leave Application" },
        { label: "Leave Application", href: "/doc/Leave%20Application" },
        { label: "Leave Encashment", href: "/doc/Leave%20Encashment" },
        { label: "Leave Allocations", children: [
          { label: "Leave Allocation", href: "/doc/Leave%20Allocation" },
          { label: "Leave Policy Assignment", href: "/doc/Leave%20Policy%20Assignment" },
          { label: "Leave Control Panel", href: "/doc/Leave%20Control%20Panel" },
        ]},
        { label: "Holidays", children: [
          { label: "Holiday List", href: "/doc/Holiday%20List" },
          { label: "Holiday List Assignment", href: "/doc/Holiday%20List%20Assignment" },
        ]},
      ]},
      { label: "Expenses", children: [
        { label: "Home", href: "/doc/Expense Claim" },
        { label: "Dashboard", href: "/doc/Expense Claim" },
        { label: "Expenses & Advances", children: [
          { label: "Expense Claim", href: "/doc/Expense%20Claim" },
          { label: "Employee Advance", href: "/doc/Employee%20Advance" },
          { label: "Expense Claim Type", href: "/doc/Expense%20Claim%20Type" },
        ]},
        { label: "Travel", children: [
          { label: "Purpose of Travel", href: "/doc/Purpose%20of%20Travel" },
          { label: "Travel Request", href: "/doc/Travel%20Request" },
          { label: "Vehicle Log", href: "/doc/Vehicle%20Log" },
          { label: "Driver", href: "/doc/Driver" },
          { label: "Vehicle", href: "/doc/Vehicle" },
        ]},
        { label: "Accounting Entries", children: [
          { label: "Payment Entry", href: "/doc/Payment%20Entry" },
          { label: "Journal Entry", href: "/doc/Journal%20Entry" },
        ]},
      ]},
      { label: "Payroll", children: [
        { label: "Home", href: "/doc/Payroll Entry" },
        { label: "Dashboard", href: "/doc/Payroll Entry" },
        { label: "Payroll Entry", href: "/doc/Payroll%20Entry" },
        { label: "Salary Structure Assignment", href: "/doc/Salary%20Structure%20Assignment" },
        { label: "Salary Slip", href: "/doc/Salary%20Slip" },
        { label: "Additional Salary", href: "/doc/Additional%20Salary" },
        { label: "Salary Withholding", href: "/doc/Salary%20Withholding" },
      ]},
      { label: "Performance", children: [
        { label: "Home", href: "/doc/Appraisal" },
        { label: "Goal", href: "/doc/Goal" },
        { label: "Appraisal Cycle", href: "/doc/Appraisal%20Cycle" },
        { label: "Appraisal", href: "/doc/Appraisal" },
        { label: "Employee Performance Feedback", href: "/doc/Employee%20Performance%20Feedback" },
        { label: "Employee Promotion", href: "/doc/Employee%20Promotion" },
      ]},
      { label: "Tenure", children: [
        { label: "Home", href: "/doc/Employee" },
        { label: "Dashboard", href: "/doc/Employee" },
        { label: "Employee Onboarding", href: "/doc/Employee%20Onboarding" },
        { label: "Employee Separation", href: "/doc/Employee%20Separation" },
        { label: "Templates", children: [
          { label: "Employee Onboarding", href: "/doc/Employee%20Onboarding" },
          { label: "Employee Separation", href: "/doc/Employee%20Separation" },
        ]},
        { label: "Grievance", children: [
          { label: "Grievance Type", href: "/doc/Grievance%20Type" },
          { label: "Employee Grievance", href: "/doc/Employee%20Grievance" },
        ]},
        { label: "Training", children: [
          { label: "Employee Skill Map", href: "/doc/Employee%20Skill%20Map" },
          { label: "Training Program", href: "/doc/Training%20Program" },
          { label: "Training Event", href: "/doc/Training%20Event" },
          { label: "Training Feedback", href: "/doc/Training%20Feedback" },
          { label: "Training Result", href: "/doc/Training%20Result" },
        ]},
      ]},
      { label: "Recruitment", children: [
        { label: "Home", href: "/doc/Job Opening" },
        { label: "Dashboard", href: "/doc/Job Opening" },
        { label: "Hiring Pipeline", href: "/doc/Job Applicant" },
        { label: "Job Opening", href: "/doc/Job%20Opening" },
        { label: "Job Applicant", href: "/doc/Job%20Applicant" },
        { label: "Interview", href: "/doc/Interview" },
        { label: "Job Offer", href: "/doc/Job%20Offer" },
        { label: "Appointment Letter", href: "/doc/Appointment%20Letter" },
        { label: "Templates", children: [
          { label: "Job Opening Template", href: "/doc/Job%20Opening%20Template" },
          { label: "Job Offer Term Template", href: "/doc/Job%20Offer%20Term%20Template" },
          { label: "Appointment Letter Template", href: "/doc/Appointment%20Letter%20Template" },
        ]},
        { label: "Planning", children: [
          { label: "Job Requisition", href: "/doc/Job%20Requisition" },
          { label: "Staffing Plan", href: "/doc/Staffing%20Plan" },
          { label: "Employee Referral", href: "/doc/Employee%20Referral" },
        ]},
      ]},
      { label: "Tax & Benefits", children: [
        { label: "Home", href: "/doc/Income Tax Slab" },
        { label: "Income Tax", children: [
          { label: "Exemption Declaration", href: "/doc/Employee Tax Exemption Declaration" },
          { label: "Employee Tax Exemption Proof Submission", href: "/doc/Employee%20Tax%20Exemption%20Proof%20Submission" },
        ]},
        { label: "Flexible Benefits", children: [
          { label: "Employee Benefit Claim", href: "/doc/Employee%20Benefit%20Claim" },
          { label: "Employee Benefit Application", href: "/doc/Employee%20Benefit%20Application" },
          { label: "Employee Benefit Ledger", href: "/doc/Employee%20Benefit%20Ledger" },
        ]},
        { label: "Gratuity", children: [
          { label: "Gratuity Rule", href: "/doc/Gratuity%20Rule" },
          { label: "Gratuity", href: "/doc/Gratuity" },
        ]},
        { label: "Tax & Exemption Settings", children: [
          { label: "Income Tax Slab", href: "/doc/Income%20Tax%20Slab" },
          { label: "Employee Tax Exemption Category", href: "/doc/Employee%20Tax%20Exemption%20Category" },
        ]},
      ]},
  ] },
  { name: "Reports", icon: "RP", children: [
      { label: "Loan Reports", children: [
        { label: "Loan Repayment and Closure", href: "/doc/Loan" },
        { label: "Loan Security Status", href: "/doc/Loan" },
        { label: "Applicant-Wise Loan Security Exposure", href: "/doc/Loan" },
        { label: "Loan Security Exposure", href: "/doc/Loan" },
        { label: "ALM Audit Report", href: "/doc/Loan" },
        { label: "Loan Outstanding Report", href: "/doc/Loan" },
        { label: "Past Cashflow Report", href: "/doc/Loan" },
        { label: "Future Cashflow Report", href: "/doc/Loan" },
        { label: "Loan Security Ledger", href: "/doc/Loan" },
        { label: "Loan Statement of Accounts", href: "/doc/Loan" },
        { label: "Disbursement Analysis", href: "/doc/Loan" },
      ]},
      { label: "Accounting Reports", children: [
        { label: "General Ledger", href: "/portal/accounts" },
        { label: "Trial Balance", href: "/portal/accounts" },
        { label: "Trial Balance for Party", href: "/portal/accounts" },
        { label: "Profit and Loss", href: "/portal/accounts" },
        { label: "Balance Sheet", href: "/portal/accounts" },
        { label: "Cash Flow", href: "/portal/accounts" },
        { label: "Consolidated Report", href: "/portal/accounts" },
        { label: "Profitability Analysis", href: "/portal/accounts" },
        { label: "Accounts Receivable", href: "/portal/accounts" },
        { label: "Accounts Payable", href: "/portal/accounts" },
      ]},
      { label: "Sales Reports", children: [
        { label: "Sales Analytics", href: "/portal/sales" },
        { label: "Sales Register", href: "/portal/sales" },
        { label: "Accounts Receivable", href: "/portal/sales" },
        { label: "Accounts Receivable Summary", href: "/portal/sales" },
        { label: "Gross Profit", href: "/portal/sales" },
      ]},
      { label: "Buying Reports", children: [
        { label: "Purchase Analytics", href: "/doc/Purchase Invoice" },
        { label: "Purchase Order Analysis", href: "/doc/Purchase Invoice" },
        { label: "Purchase Register", href: "/doc/Purchase Invoice" },
        { label: "Supplier Quotation Comparison", href: "/doc/Purchase Invoice" },
        { label: "Accounts Payable", href: "/doc/Purchase Invoice" },
        { label: "Accounts Payable Summary", href: "/doc/Purchase Invoice" },
      ]},
      { label: "Construction Project Reports", children: [
        { label: "Project Summary", href: "/doc/Project" },
        { label: "Timesheet Billing Summary", href: "/doc/Project" },
        { label: "Daily Timesheet Summary", href: "/doc/Project" },
        { label: "Delayed Tasks Summary", href: "/doc/Project" },
      ]},
      { label: "Stock Reports", children: [
        { label: "Stock Ledger", href: "/doc/Item" },
        { label: "Stock Balance", href: "/doc/Item" },
        { label: "Stock Projected Qty", href: "/doc/Item" },
        { label: "Stock Ageing", href: "/doc/Item" },
        { label: "Stock Analytics", href: "/doc/Item" },
      ]},
      { label: "Asset Reports", children: [
        { label: "Asset Depreciation Ledger", href: "/doc/Asset" },
        { label: "Asset Depreciations", href: "/doc/Asset" },
        { label: "Asset Activity", href: "/doc/Asset%20Activity" },
      ]},
      { label: "HR Reports", children: [
        { label: "Shift & Attendance", children: [
          { label: "Monthly Attendance Shifts", href: "/doc/Attendance" },
          { label: "Shift Attendance", href: "/doc/Attendance" },
          { label: "Employee Hours Utilization", href: "/doc/Attendance" },
          { label: "Project Profitability", href: "/doc/Attendance" },
        ]},
        { label: "Leaves", children: [
          { label: "Leave Balance", href: "/doc/Leave Application" },
          { label: "Leave Balance Summary", href: "/doc/Leave Application" },
          { label: "Employees Working on Projects", href: "/doc/Leave Application" },
        ]},
        { label: "Expenses", children: [
          { label: "Unpaid Expense Claim", href: "/portal/accounts" },
          { label: "Vehicle Expenses", href: "/portal/accounts" },
          { label: "General Ledger", href: "/portal/accounts" },
        ]},
        { label: "Payroll", children: [
          { label: "Employee CTC Break-up", href: "/portal/accounts" },
          { label: "Salary Register", href: "/portal/accounts" },
          { label: "General Ledger", href: "/portal/accounts" },
        ]},
        { label: "Performance", children: [
          { label: "Appraisal Overview", href: "/doc/Appraisal" },
        ]},
        { label: "Tenure", children: [
          { label: "Employee Exits", href: "/doc/Employee" },
          { label: "Employee Birthday", href: "/doc/Employee" },
          { label: "Employee Information", href: "/doc/Employee" },
          { label: "Employee Analytics", href: "/doc/Employee" },
        ]},
        { label: "Tax & Benefits", children: [
          { label: "Income Tax Computation", href: "/portal/accounts" },
          { label: "Income Tax Deductions", href: "/portal/accounts" },
          { label: "Accrued Earnings Report", href: "/portal/accounts" },
        ]},
      ]},
  ] },
  { name: "COMPANY Settings", icon: "ST", children: [
      { label: "Company", children: [
        { label: "Home", href: "/doc/Company" },
        { label: "Company", href: "/doc/Company" },
        { label: "Users", href: "/doc/User" },
        { label: "Organization", children: [
          { label: "Branch", href: "/doc/Branch" },
          { label: "Department", href: "/doc/Department" },
          { label: "Designation", href: "/doc/Designation" },
          { label: "Holiday List", href: "/doc/Holiday%20List" },
        ]},
        { label: "Access", children: [
          { label: "Role", href: "/doc/Role" },
          { label: "Role Permission for Page and Report", href: "/doc/Role%20Permission%20for%20Page%20and%20Report" },
          { label: "User Permission", href: "/doc/User%20Permission" },
          { label: "Authorization Rule", href: "/doc/Authorization%20Rule" },
        ]},
        { label: "Printing", children: [
          { label: "Letter Head", href: "/doc/Letter%20Head" },
          { label: "Print Format", href: "/doc/Print%20Format" },
          { label: "Print", href: "/doc/Print Format" },
        ]},
        { label: "Email", children: [
          { label: "Email Account", href: "/doc/Email%20Account" },
          { label: "Email Template", href: "/doc/Email%20Template" },
          { label: "Email Digest", href: "/doc/Email%20Digest" },
        ]},
        { label: "Data", children: [
          { label: "Data Import", href: "/doc/Data%20Import" },
          { label: "Rename Tool", href: "/doc/Rename%20Tool" },
          { label: "Bulk Transaction Log", href: "/doc/Bulk%20Transaction%20Log" },
          { label: "Transaction Deletion Record", href: "/doc/Transaction%20Deletion%20Record" },
        ]},
        { label: "Integrations", children: [
          { label: "Incoming Call", href: "/doc/Communication" },
          { label: "Voice Call", href: "/doc/Communication" },
          { label: "Call Log", href: "/doc/Call%20Log" },
          { label: "Telephony Call Type", href: "/doc/Telephony%20Call%20Type" },
          { label: "Communication Medium", href: "/doc/Communication%20Medium" },
          { label: "Code List", href: "/doc/Code%20List" },
          { label: "Common Code", href: "/doc/Common%20Code" },
        ]},
        { label: "System", children: [
          { label: "Details", href: "/doc/System Settings" },
          { label: "Login", href: "/doc/System Settings" },
          { label: "Password", href: "/doc/System Settings" },
          { label: "Email", href: "/doc/System Settings" },
          { label: "Files", href: "/doc/System Settings" },
          { label: "App", href: "/doc/System Settings" },
          { label: "Display", href: "/doc/System Settings" },
          { label: "Backups", href: "/doc/System Settings" },
          { label: "Advanced", href: "/doc/System Settings" },
          { label: "AI Agents", href: "/doc/System Settings" },
        ]},
        { label: "Buying", children: [
          { label: "Supplier Group", href: "/doc/Supplier%20Group" },
          { label: "Supplier Scorecard", href: "/doc/Supplier%20Scorecard" },
          { label: "Buying", href: "/doc/Buying Settings" },
        ]},
        { label: "Sales", children: [
          { label: "Customer Group", href: "/doc/Customer%20Group" },
          { label: "Territory", href: "/doc/Territory" },
          { label: "Sales Person", href: "/doc/Sales%20Person" },
          { label: "Selling", href: "/doc/Selling Settings" },
        ]},
        { label: "Accounting", children: [
          { label: "Company", href: "/doc/Company" },
          { label: "Fiscal Year", href: "/doc/Fiscal%20Year" },
          { label: "Chart of Cost Centers", href: "/doc/Cost Center" },
          { label: "Accounting Dimension", href: "/doc/Accounting%20Dimension" },
          { label: "Account Category", href: "/doc/Account%20Category" },
          { label: "Financial Report Template", href: "/doc/Financial%20Report%20Template" },
          { label: "Mode of Payment", href: "/doc/Mode%20of%20Payment" },
          { label: "Payment Terms Template", href: "/doc/Payment%20Terms%20Template" },
          { label: "Currency Exchange", href: "/doc/Currency%20Exchange" },
          { label: "Subscription", href: "/doc/Subscription" },
        ]},
        { label: "Asset", children: [
          { label: "Asset Category", href: "/doc/Asset%20Category" },
          { label: "Location", href: "/doc/Location" },
          { label: "Asset Category Account", href: "/doc/Asset%20Category%20Account" },
        ]},
      ]},
      { label: "Property Management", children: [
        { label: "Rent Payments", href: "/portal/collections" },
        { label: "Finances", href: "/portal/accounts" },
        { label: "Billing", href: "/doc/Sales Invoice" },
        { label: "Pre Screener", href: "/doc/Customer" },
        { label: "Application", href: "/doc/Customer" },
        { label: "Advanced", href: "/doc/System Settings" },
      ]},
      { label: "Construction Project", children: [
        { label: "Activity Type", href: "/doc/Activity%20Type" },
        { label: "Activity Cost", href: "/doc/Activity%20Cost" },
        { label: "Project Type", href: "/doc/Project%20Type" },
        { label: "Task Type", href: "/doc/Task%20Type" },
        { label: "Project Template", href: "/doc/Project%20Template" },
        { label: "Project Update", href: "/doc/Project%20Update" },
        { label: "Project", href: "/doc/Project" },
      ]},
      { label: "Stock", children: [
        { label: "Item Group", href: "/doc/Item%20Group" },
        { label: "Item Attribute", href: "/doc/Item%20Attribute" },
        { label: "Brand", href: "/doc/Brand" },
        { label: "UOM", href: "/doc/UOM" },
        { label: "Inventory Dimension", href: "/doc/Inventory%20Dimension" },
        { label: "Stock", href: "/doc/Item" },
        { label: "Item Variant", href: "/doc/Item%20Variant" },
        { label: "Delivery", href: "/doc/Delivery Note" },
        { label: "Stock Reposting Settings", href: "/doc/Stock%20Reposting%20Settings" },
      ]},
      { label: "Loan Origination", children: [
        { label: "Loan Origination", href: "/doc/Loan%20Origination%20Settings" },
        { label: "Loan Document Type", href: "/doc/Loan%20Document%20Type" },
        { label: "Loan Lead", href: "/doc/Loan%20Lead" },
        { label: "Loan Purpose", href: "/doc/Loan%20Purpose" },
        { label: "Soft Credit Report pull", href: "/doc/Credit%20Bureau%20Report" },
        { label: "Lender Matching", href: "/doc/Loan%20Product" },
        { label: "Lending", href: "/doc/Lending%20Settings" },
        { label: "Loan Import Details", href: "/doc/Loan%20Import%20Details" },
        { label: "Lending Telemetry Milestone", href: "/doc/Lending%20Telemetry%20Milestone" },
      ]},
      { label: "HR", children: [
        { label: "Home", href: "/doc/Employee" },
        { label: "Dashboard", href: "/doc/Employee" },
        { label: "Employee", href: "/doc/Employee" },
        { label: "Organizational Chart", href: "/doc/Employee" },
        { label: "Masters", children: [
          { label: "Company", href: "/doc/Company" },
          { label: "Branch", href: "/doc/Branch" },
          { label: "Department", href: "/doc/Department" },
          { label: "Designation", href: "/doc/Designation" },
          { label: "Employee Group", href: "/doc/Employee%20Group" },
          { label: "Employee Grade", href: "/doc/Employee%20Grade" },
        ]},
        { label: "Recruitment", children: [
          { label: "Skill", href: "/doc/Skill" },
          { label: "Interview Type", href: "/doc/Interview%20Type" },
        ]},
        { label: "Performance", children: [
          { label: "Appraisal Template", href: "/doc/Appraisal%20Template" },
          { label: "KRA", href: "/doc/KRA" },
          { label: "Employee Feedback Criteria", href: "/doc/Employee%20Feedback%20Criteria" },
        ]},
        { label: "Payroll", children: [
          { label: "Salary Component", href: "/doc/Salary%20Component" },
          { label: "Salary Structure", href: "/doc/Salary%20Structure" },
        ]},
        { label: "Employee", href: "/doc/Employee" },
        { label: "Leaves", href: "/doc/Leave Application" },
        { label: "Expenses", href: "/doc/Expense Claim" },
        { label: "Shift and Attendance", href: "/doc/Attendance" },
        { label: "Tenure", href: "/doc/Employee" },
        { label: "Recruitment", href: "/doc/Job Opening" },
        { label: "Leave", children: [
          { label: "Leave Type", href: "/doc/Leave%20Type" },
          { label: "Leave Policy", href: "/doc/Leave%20Policy" },
          { label: "Leave Period", href: "/doc/Leave%20Period" },
          { label: "Leave Block List", href: "/doc/Leave%20Block%20List" },
        ]},
      ]},
  ] },
];

// Back-compat: the dashboard + API routes read modules as { name, icon,
// entries: [{ doctype, label }] }. Derived from NAV_SECTIONS so the
// sidebar stays the single source of truth; entries are the section's
// DocType leaves only, deduped, label = the DocType name.
export type NavEntry = { doctype: string; label: string };
export type NavModule = { name: string; icon: string; entries: NavEntry[] };
function docEntries(nodes: NavNode[], out: Map<string, NavEntry>): void {
  for (const n of nodes) {
    if (n.children) { docEntries(n.children, out); continue; }
    if (n.href && n.href.startsWith("/doc/") && !n.href.includes("?")) {
      const dt = decodeURIComponent(n.href.slice(5));
      if (!out.has(dt)) out.set(dt, { doctype: dt, label: dt });
    }
  }
}
export const NAVMAP: NavModule[] = NAV_SECTIONS.map((s) => {
  const m = new Map<string, NavEntry>();
  docEntries(s.children, m);
  return { name: s.name, icon: s.icon, entries: [...m.values()] };
});

// The section that NAMES this DocType (a leaf whose label is the DocType
// itself). The doc screens use it for their breadcrumb — the page names
// itself; the sidebar never does. First section in rail order wins.
export function sectionForDoctype(doctype: string): string | null {
  for (const s of NAV_SECTIONS) {
    let found = false;
    const walk = (nodes: NavNode[]): void => {
      for (const n of nodes) {
        if (found) return;
        if (n.children) { walk(n.children); continue; }
        if (n.label === doctype) found = true;
      }
    };
    walk(s.children);
    if (found) return s.name;
  }
  return null;
}

// Sunny's own DOMAINS registry from SUBMARKET.html (kept verbatim).
export type PortalDomain = {
  key: string; label: string; icon: string;
  groups: { name: string; icon: string; screens: { id: string; label: string }[] }[];
};
export const PORTAL_DOMAINS: PortalDomain[] = [
  { key: "dashboard", label: "Dashboard", icon: "dashboard", groups: [
    { name: "Overview", icon: "play_circle", screens: [
      { id: "investor-dashboard", label: "Investor Dashboard" },
      { id: "alert-details", label: "Alert Details" },
    ] },
    { name: "Account", icon: "manage_accounts", screens: [
      { id: "my-account", label: "My Account" },
      { id: "deal-alert", label: "DealAlert Settings" },
      { id: "pm-assign", label: "Property Manager" },
    ] },
  ] },
  { key: "search", label: "Search & Discovery", icon: "travel_explore", groups: [
    { name: "Find Properties", icon: "search", screens: [
      { id: "search-entry", label: "Search Entry" },
      { id: "buy-find", label: "Buy / Find Properties" },
      { id: "find-investors", label: "Find Investors" },
      { id: "saved-searches", label: "Saved Searches" },
      { id: "investor-insights", label: "Investor Insights (Map)" },
    ] },
    { name: "Find Deals", icon: "local_fire_department", screens: [
      { id: "on-market", label: "On Market" },
      { id: "off-market", label: "Off Market" },
      { id: "pre-foreclosure", label: "Pre-Foreclosure" },
      { id: "vacant", label: "Vacant" },
      { id: "high-equity", label: "High Equity" },
      { id: "auctions", label: "Auctions" },
      { id: "bank-owned", label: "Bank Owned" },
      { id: "liens", label: "Liens" },
    ] },
    { name: "Map & Analytics", icon: "map", screens: [
      { id: "map-mechanics", label: "Map Mechanics" },
      { id: "choropleth", label: "Thematic Choropleth" },
      { id: "analytics-drop", label: "Analytics Rollups" },
    ] },
    { name: "Results", icon: "list", screens: [
      { id: "results", label: "Results" },
      { id: "insights", label: "Investor Insights" },
      { id: "comp-map", label: "Comp Map" },
      { id: "nearby", label: "Nearby Properties" },
    ] },
  ] },
  { key: "marketplace", label: "Marketplace", icon: "storefront", groups: [
    { name: "Listings", icon: "sell", screens: [
      { id: "listing-detail", label: "Listing Detail" },
      { id: "on-market-tab", label: "For Sale on Market" },
      { id: "buyer-inquiries", label: "Buyer Inquiries" },
    ] },
    { name: "Performance", icon: "insights", screens: [
      { id: "best-data", label: "Best Property Data" },
      { id: "market-toggles", label: "Market Toggles" },
      { id: "vacant-listing", label: "Vacant Unit Listing" },
    ] },
  ] },
  { key: "intelligence", label: "Property Intelligence", icon: "analytics", groups: [
    { name: "Facts", icon: "home_work", screens: [
      { id: "property-details", label: "Property Details" },
      { id: "quick-view", label: "Popup Quick View" },
      { id: "tax-assessment", label: "Tax Assessment" },
    ] },
    { name: "Valuation", icon: "price_check", screens: [
      { id: "appraiser-ai", label: "Appraiser AI" },
      { id: "comps", label: "Property Comps" },
      { id: "deal-scoring", label: "Deal Scoring" },
    ] },
    { name: "Enrichment", icon: "hub", screens: [
      { id: "skip-tracing", label: "Skip Tracing" },
      { id: "owners-drawer", label: "Owners Drawer" },
      { id: "entity-resolution", label: "Entity Resolution" },
      { id: "distress", label: "Distress Signals" },
      { id: "eviction", label: "Eviction Docket" },
      { id: "vision", label: "Vision Enrichment" },
      { id: "transactions", label: "Transaction History" },
    ] },
  ] },
  { key: "deals", label: "Deal Management", icon: "handshake", groups: [
    { name: "Pipeline", icon: "view_kanban", screens: [
      { id: "deal-flow", label: "Deal Flow" },
      { id: "collaborations", label: "Collaborations" },
      { id: "underwriting", label: "Underwriting Workflow" },
    ] },
    { name: "Leads & Lists", icon: "playlist_add", screens: [
      { id: "lead-pipeline", label: "Lead Pipeline" },
      { id: "saved-searches", label: "Saved Searches" },
      { id: "list-pipeline", label: "List Pipeline" },
    ] },
    { name: "Teams", icon: "groups", screens: [
      { id: "team-collab", label: "Team Collaboration" },
      { id: "liquidity-lock", label: "Liquidity Lock" },
    ] },
  ] },
  { key: "sell", label: "Sell & List", icon: "add_business", groups: [
    { name: "Actions", icon: "play_circle", screens: [
      { id: "sell", label: "Sell Property" },
      { id: "add-property", label: "Add Property" },
      { id: "my-properties", label: "My Properties" },
    ] },
    { name: "Listing Management", icon: "checklist", screens: [
      { id: "listing-mgmt", label: "Property Listing Mgmt" },
    ] },
  ] },
  { key: "financing", label: "Financing & Capital", icon: "account_balance", groups: [
    { name: "Readiness", icon: "rocket_launch", screens: [
      { id: "purchase-ready", label: "Purchase Readiness" },
      { id: "loan-options", label: "Explore Loan Options" },
      { id: "financing-card", label: "Financing Card" },
    ] },
    { name: "Loan Shopping", icon: "compare_arrows", screens: [
      { id: "loan-comparison", label: "Loan Comparison" },
      { id: "top-lenders", label: "Top Lenders" },
      { id: "origination", label: "Loan Origination Pipeline" },
    ] },
    { name: "Borrower", icon: "person_search", screens: [
      { id: "borrower-workspace", label: "Borrowers Workspace" },
      { id: "credit-report", label: "Soft Credit Report" },
      { id: "lender-matching", label: "Lender Matching" },
      { id: "assumable", label: "Assumable Mortgages" },
    ] },
    { name: "Funding", icon: "payments", screens: [
      { id: "closing-costs", label: "Closing Costs" },
      { id: "funding", label: "Funding" },
      { id: "dscr", label: "DSCR / CRE Packages" },
    ] },
  ] },
  { key: "portfolio", label: "Portfolio & Assets", icon: "domain", groups: [
    { name: "Overview", icon: "play_circle", screens: [
      { id: "portfolio-dashboard", label: "Portfolio Dashboard" },
      { id: "distributions", label: "Distributions Ledger" },
      { id: "earnings", label: "Earnings Trend" },
      { id: "mark-to-market", label: "Mark-to-Market" },
    ] },
    { name: "Performance", icon: "monitoring", screens: [
      { id: "performance", label: "Performance Workbook" },
      { id: "monthly-op", label: "Monthly Operating Report" },
      { id: "footprint-map", label: "Footprint Map" },
    ] },
    { name: "Asset Detail", icon: "apartment", screens: [
      { id: "asset-workbench", label: "Asset Detail Workbench" },
      { id: "rent-collected", label: "Rent Collected" },
      { id: "vacant-occupied", label: "Vacant / Occupied Units" },
      { id: "service-requests", label: "Service Requests" },
    ] },
  ] },
  { key: "projects", label: "Projects & Construction", icon: "engineering", groups: [
    { name: "Projects", icon: "architecture", screens: [
      { id: "project-mgmt", label: "Project Management" },
      { id: "capex", label: "CapEx" },
      { id: "construction", label: "Construction Plan" },
      { id: "rehab-calc", label: "Rehab Calculator" },
      { id: "turn-estimate", label: "Turn Estimate" },
      { id: "turns", label: "Turns & Renovations" },
    ] },
  ] },
  { key: "modeling", label: "Financial Modeling", icon: "functions", groups: [
    { name: "Models", icon: "stacked_line_chart", screens: [
      { id: "dcf", label: "DCF Valuation" },
      { id: "scenario", label: "Scenario Modeling" },
      { id: "cash-waterfall", label: "Cash Flow Waterfall" },
      { id: "monte-carlo", label: "Monte Carlo" },
      { id: "credit", label: "Credit & Transition" },
      { id: "liquidity", label: "Liquidity & Velocity" },
      { id: "tax-opt", label: "Tax Optimization" },
    ] },
    { name: "Underwriting", icon: "balance", screens: [
      { id: "deal-metrics", label: "Deal Metrics" },
      { id: "assumptions", label: "Assumption Inputs" },
      { id: "underwriting-calc", label: "Underwriting Calculator" },
    ] },
    { name: "Scoring", icon: "grade", screens: [
      { id: "scoring", label: "BuyAbility / Motivation" },
      { id: "equity", label: "Equity & Yield" },
      { id: "variance", label: "Variance Engine" },
    ] },
  ] },
  { key: "strategies", label: "Investment Strategies", icon: "school", groups: [
    { name: "Playbooks", icon: "menu_book", screens: [
      { id: "wholesaling", label: "Wholesaling" },
      { id: "long-term", label: "Long Term Rental" },
      { id: "multifamily", label: "Multifamily Investing" },
      { id: "fix-flip", label: "Fix & Flip" },
      { id: "subject-to", label: "Subject-To" },
      { id: "brrrr", label: "BRRRR" },
      { id: "str", label: "Short Term Rental" },
    ] },
  ] },
  { key: "contacts", label: "Relationships (CRM)", icon: "contacts", groups: [
    { name: "CRM Tools", icon: "hub", screens: [
      { id: "crm-dashboard", label: "CRM Dashboard" },
      { id: "crm-leads", label: "Leads" },
      { id: "crm-deals", label: "Deals" },
      { id: "crm-appointments", label: "Appointments" },
      { id: "crm-pipelines", label: "Pipelines" },
    ] },
  ] },
  { key: "operations", label: "Operations & Admin", icon: "settings", groups: [
    { name: "CRM", icon: "contacts", screens: [
      { id: "crm", label: "Relationship Management" },
      { id: "my-contacts", label: "My Contacts" },
      { id: "groups", label: "Groups" },
    ] },
    { name: "Marketing", icon: "campaign", screens: [
      { id: "campaigns", label: "Marketing Campaigns" },
      { id: "collaboration", label: "Collaboration" },
    ] },
    { name: "Finance Ops", icon: "receipt_long", screens: [
      { id: "expenses", label: "Expense Management" },
      { id: "ledger", label: "Ledger / FP&A" },
      { id: "collections", label: "Collections Ledger" },
      { id: "sales-mgmt", label: "Sales Management" },
    ] },
    { name: "Compliance", icon: "gavel", screens: [
      { id: "legal", label: "Legal Distress Filters" },
      { id: "compliance", label: "Compliance (DNC/TCPA)" },
      { id: "document-vault", label: "Document Vault" },
    ] },
  ] },
  { key: "accounting", label: "Accounting", icon: "calculate", groups: [
    { name: "Bank transactions", icon: "account_balance", screens: [
      { id: "bank-transactions", label: "Bank transactions" },
      { id: "receipts", label: "Receipts" },
      { id: "reconcile", label: "Reconcile" },
      { id: "chart-of-accounts", label: "Chart of accounts" },
    ] },
    { name: "Expense transactions", icon: "receipt_long", screens: [
      { id: "expense-transactions", label: "Expense transactions" },
      { id: "vendors", label: "Vendors" },
      { id: "bills", label: "Bills" },
      { id: "pay-bills", label: "Pay bills" },
      { id: "contractors", label: "Contractors" },
    ] },
    { name: "Revenue transactions", icon: "attach_money", screens: [
      { id: "revenue-transactions", label: "Revenue transactions" },
      { id: "invoices", label: "Invoices" },
      { id: "payment-links", label: "Payment links" },
      { id: "sales-channels", label: "Sales channels" },
      { id: "payouts", label: "Payouts" },
      { id: "estimates", label: "Estimates" },
    ] },
    { name: "Taxes", icon: "gavel", screens: [
      { id: "create-tax-return", label: "Create tax return" },
      { id: "download-tax-summary", label: "Download tax summary" },
      { id: "tax-summary", label: "Tax summary" },
      { id: "income-transactions", label: "Income from your transactions" },
      { id: "depreciable-assets", label: "Depreciable business assets" },
    ] },
  ] },
];




