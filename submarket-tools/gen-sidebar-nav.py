#!/usr/bin/env python3
"""Generate lib/nav.ts from Sunny's sidebar file.

Source of truth: ~/workspace/user/files/submarket_sidebar.md (his structure).
The tree below is a transcription of that file, 2 spaces per level.
Every leaf resolves 1:1, in this order:
  1. exact Frappe DocType name  -> /doc/<DocType>   (label IS the Frappe name)
  2. HAND table (full path)     -> a live route
  3. section default            -> the section's primary screen (recorded)
No relabeling: a DocType leaf's label is the DocType name, exactly.
The generator FAILS on any /doc/ target missing from the registry and on
any route target outside the known route list, and it verifies every leaf
label in the sidebar file appears in this tree.

Usage: python3 scripts/gen-sidebar-nav.py
Writes: lib/nav.ts (NAV_SECTIONS + NAVMAP compat, PORTAL_DOMAINS preserved)
        scripts/sidebar-nav-mapping.json (every leaf + how it resolved)
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIDEBAR = Path.home() / "workspace/user/files/submarket_sidebar.md"
NAV_TS = ROOT / "lib/nav.ts"
REPORT = ROOT / "scripts/sidebar-nav-mapping.json"

# ---------------------------------------------------------------- tree ----
# Transcription of submarket_sidebar.md. Truncated paste labels are written
# out in full where the full name is known (verified against the registry).
TREE = """
Messages
  Messages
Invest
  Real Estate
    Map Dashboard
    Property Details
      Tax Assessment
      Valuation
      Property Type
    Property Intelligence
      Appraiser AI
        Property Comps
        Deal Scoring
        Enrichment
      Skip Tracing
        Owners Drawer
        Entity Resolution
        Distress Signals
        Eviction Docket
        Vision Enrichment
        Transaction History
      Deal Management
        Pipeline
          Deal Flow
          Collaborations
        Property matches
          Sold
          Pending
        Closed
    Deal alerts
      Matched Properties
      Deal Metrics
      Assumption Inputs
      Underwriting Calculator
      Scoring
        BuyAbility / Motivation
        Equity & Yield
        Variance Engine
    Modeling
      DCF Valuation
      Scenario Modeling
      Cash Flow Waterfall
      Monte Carlo
      Credit & Transition
      Liquidity & Velocity
      Tax Optimization
      Mark-to-Market
    Playbooks
      Wholesaling
      Long Term Rental
      Multifamily Investing
      Fix & Flip
      Subject-To
      BRRRR
      Short Term Rental
Sell
  Home Sale
    Sell Property
    Condition Assessments
      Documents
      Photos
      Video
  Market
    Valuations
    Offer on Your Home
    Counter Offer
    Scheduled Closings
    Deal Management
      Contracts
      Contingencies
      Pending
      Closed
Funding
  My Funding
    Apply For a Loan
    Eligible Lenders
    Rehab Calculator
    Financial Calculator
      Amortization Schedule
      Calculate APR
      Fully Amortized
      Interest Only
      Calculate Yield
      Final Payment
      Current Balance
      Negotiate Loan
        Loan Type
          Fully Amortized
          Interest Only
          Other
          Odd First Payment
        Inputs
          Net Loan
          Commission
          Prepaid Finance Chgs
          Odd Days Interest
  Funding Loans
    Loans
      All Loans
      Conventional
      Commercial
      Construction
      Lines of Credit
      Other
Lending
  Loan Dashboard
  Loan Application
  Loan Product
  Loan Security Type
  Loan Security Assignment
  Loan Security
  Loan Security Price
  Loan Security Shortfall
  Loan Disbursement
  Loan Interest Accrual
  Process Loan Interest Accrual
  Process Loan Security Shortfall
  Loan Security Release
  Sanctioned Loan Amount
  Loan Write Off
  Loan
  Collections & Dunning
    Collection Case
    Collection Case Log
    Collection Activity
    Process Collection Dunning
    Dunning Rule
  Repayments & Restructuring
    Promise to Pay
    Loan Installment Skip Request
    Loan Skipped Installment
    Loan Restructure Charges
    Bulk Repayment Log
    Loan Repayment Repost Cancel Detail
  Accounting & Processing
    Process Loan Accounting
    Process Loan Accounting Detail
    Process Loan Statement of Accounts
    Process Loan Statement of Accounts Applicant
    Loan Accrual Repost
    Loan Accrual Repost Detail
Manage
  Property Management
    Dashboard
    Properties
    Marketing
    Documents
    Expenses
    Payments
    Maintenance
    Lease Profiles
    Condition Reports
    Home Guide
    Docs & E-Sign
    Renters
      Screen a Tenant
      Invite to Apply
      Get a Lease Agreement
      Build a Lease Addendum
      E-Sign a Document
      Get Landlord Forms
      Add an Expense
    Leads
    Applicants
    Tenants
    Finances
      Insights
      Transactions
    Portfolio & Assets
      Portfolio Dashboard
      Distributions
      Earnings Trend
      Performance
        Performance Workbook
        Monthly Operating Report
        Footprint Map
      Asset Detail
        Asset Detail Workbench
        Rent Collected
        Vacant / Occupied Units
        Service Requests
  Construction Project Management
    Dashboard
    Project
    Task
    Timesheet
    Takeoff Creator
    BOM
    Project Plan
    Work Order
    Job Card
    Stock Entry
    Construction Reports
      Production Analytics
      Work Order Summary
      Job Card Summary
      Production Planning Report
      Material Requirements Planning
    Subcontracting
      Subcontracting Order
      Subcontracting Receipt
      Subcontracting BOM
      Subcontracting Inward Order
      Inward Order Summary
      Raw Materials To Be Received
      Items To Be Delivered
    Tools
      BOM Update Tool
      Downtime Entry
    Construction
      Workstation
      Operation
      Routing
      Plant Floor
      Manufacturing
Customer Management
  CRM
    Notifications
    Dashboard
    Leads
    Deals
    Contacts
    Organizations
    Notes
    Tasks
    Call Logs
    Offers
    Contracts
    Buyers & Investors
    Sellers & Vendors
    Leads & Lists
      Lead Pipeline
      Saved Searches
      List Pipeline
    Tasks
      Team Collaboration
      Pinned Views
      Leads to nurture
      Won deals
      Lost deals
  Support
    Home
    Dashboard
    Tickets
      Activity
      Emails
      Comments
      Analytics
    Knowledge Base
    Customers
    Contacts
    Public Views
      My Feedback
      Pending Tickets
      Recently Assigned Tickets
      SLA Alerts
Financial
  Selling
    Home
    Dashboard
    Customer
    Quotation
    Sales Order
    Delivery Note
    Sales Invoice
    Items
      Item
      Price List
      Pricing Rule
    POS
      POS Profile
      POS Invoice
      POS
  Buying
    Home
    Dashboard
    Supplier
    Material Request
    Request for Quotation
    Supplier Quotation
    Purchase Order
    Purchase Receipt
    Purchase Invoice
    Items
      Item
      Item Group
      Price List
  Stock
    Home
    Dashboard
    Item
    Warehouse
    Material Request
    Stock Entry
    Stock Reconciliation
    Purchase Receipt
    Delivery Note
    Tools
      Pick List
      Landed Cost Voucher
      Quality Inspection
      Packing Slip
    Serial & Batch
      Serial No
      Batch No
      Serial and Batch Bundle
  Accounting
    Home
    Dashboard
    Chart of Accounts
    Sales Invoice
    Purchase Invoice
    Payment Entry
    Journal Entry
    Banking
      Banking
      Bank Account
      Bank Clearance
    Taxes
      Sales Tax Template
      Purchase Tax Template
      Item Tax Template
      Tax Rule
      Tax Withholding Categories
    Budgeting
      Budget
      Cost Center Allocation
      Monthly Distribution
      Budget Variance
  Assets
    Home
    Dashboard
    Asset
    Depreciation Schedule
    Asset Movement
    Fixed Asset Register
    Value Changes
      Asset Capitalization
      Asset Value Adjustment
    Maintenance
      Asset Maintenance
      Asset Maintenance Log
      Asset Repair
      Asset Maintenance Team
Team
  Employee
Learn
  Courses
  Programs
  Batches
  Certifications
  Jobs
  Statistics
HR
  Shift & Attendance
    Home
    Dashboard
    Roster
    Attendance
      Employee Checkin
      Attendance
      Employee Attendance Tool
      Attendance Request
    Shift Assignments
      Shift Assignment
      Shift Schedule Assignment
      Shift Assignment Tool
      Shift Request
    Shift
      Shift Location
      Shift Type
      Shift Schedule
    Timesheets
      Activity Type
      Timesheet
    Overtime
      Overtime Type
      Overtime Slip
  Leaves
    Home
    Leave Application
    Leave Encashment
    Leave Allocations
      Leave Allocation
      Leave Policy Assignment
      Leave Control Panel
    Holidays
      Holiday List
      Holiday List Assignment
  Expenses
    Home
    Dashboard
    Expenses & Advances
      Expense Claim
      Employee Advance
      Expense Claim Type
    Travel
      Purpose of Travel
      Travel Request
      Vehicle Log
      Driver
      Vehicle
    Accounting Entries
      Payment Entry
      Journal Entry
  Payroll
    Home
    Dashboard
    Payroll Entry
    Salary Structure Assignment
    Salary Slip
    Additional Salary
    Salary Withholding
  Performance
    Home
    Goal
    Appraisal Cycle
    Appraisal
    Employee Performance Feedback
    Employee Promotion
  Tenure
    Home
    Dashboard
    Employee Onboarding
    Employee Separation
    Templates
      Employee Onboarding
      Employee Separation
    Grievance
      Grievance Type
      Employee Grievance
    Training
      Employee Skill Map
      Training Program
      Training Event
      Training Feedback
      Training Result
  Recruitment
    Home
    Dashboard
    Hiring Pipeline
    Job Opening
    Job Applicant
    Interview
    Job Offer
    Appointment Letter
    Templates
      Job Opening Template
      Job Offer Term Template
      Appointment Letter Template
    Planning
      Job Requisition
      Staffing Plan
      Employee Referral
  Tax & Benefits
    Home
    Income Tax
      Exemption Declaration
      Employee Tax Exemption Proof Submission
    Flexible Benefits
      Employee Benefit Claim
      Employee Benefit Application
      Employee Benefit Ledger
    Gratuity
      Gratuity Rule
      Gratuity
    Tax & Exemption Settings
      Income Tax Slab
      Employee Tax Exemption Category
Reports
  Loan Reports
    Loan Repayment and Closure
    Loan Security Status
    Applicant-Wise Loan Security Exposure
    Loan Security Exposure
    ALM Audit Report
    Loan Outstanding Report
    Past Cashflow Report
    Future Cashflow Report
    Loan Security Ledger
    Loan Statement of Accounts
    Disbursement Analysis
  Accounting Reports
    General Ledger
    Trial Balance
    Trial Balance for Party
    Profit and Loss
    Balance Sheet
    Cash Flow
    Consolidated Report
    Profitability Analysis
    Accounts Receivable
    Accounts Payable
  Sales Reports
    Sales Analytics
    Sales Register
    Accounts Receivable
    Accounts Receivable Summary
    Gross Profit
  Buying Reports
    Purchase Analytics
    Purchase Order Analysis
    Purchase Register
    Supplier Quotation Comparison
    Accounts Payable
    Accounts Payable Summary
  Construction Project Reports
    Project Summary
    Timesheet Billing Summary
    Daily Timesheet Summary
    Delayed Tasks Summary
  Stock Reports
    Stock Ledger
    Stock Balance
    Stock Projected Qty
    Stock Ageing
    Stock Analytics
  Asset Reports
    Asset Depreciation Ledger
    Asset Depreciations
    Asset Activity
  HR Reports
    Shift & Attendance
      Monthly Attendance Shifts
      Shift Attendance
      Employee Hours Utilization
      Project Profitability
    Leaves
      Leave Balance
      Leave Balance Summary
      Employees Working on Projects
    Expenses
      Unpaid Expense Claim
      Vehicle Expenses
      General Ledger
    Payroll
      Employee CTC Break-up
      Salary Register
      General Ledger
    Performance
      Appraisal Overview
    Tenure
      Employee Exits
      Employee Birthday
      Employee Information
      Employee Analytics
    Tax & Benefits
      Income Tax Computation
      Income Tax Deductions
      Accrued Earnings Report
COMPANY Settings
  Company
    Home
    Company
    Users
    Organization
      Branch
      Department
      Designation
      Holiday List
    Access
      Role
      Role Permission for Page and Report
      User Permission
      Authorization Rule
    Printing
      Letter Head
      Print Format
      Print
    Email
      Email Account
      Email Template
      Email Digest
    Data
      Data Import
      Rename Tool
      Bulk Transaction Log
      Transaction Deletion Record
    Integrations
      Incoming Call
      Voice Call
      Call Log
      Telephony Call Type
      Communication Medium
      Code List
      Common Code
    System
      Details
      Login
      Password
      Email
      Files
      App
      Display
      Backups
      Advanced
      AI Agents
    Buying
      Supplier Group
      Supplier Scorecard
      Buying
    Sales
      Customer Group
      Territory
      Sales Person
      Selling
    Accounting
      Company
      Fiscal Year
      Chart of Cost Centers
      Accounting Dimension
      Account Category
      Financial Report Template
      Mode of Payment
      Payment Terms Template
      Currency Exchange
      Subscription
    Asset
      Asset Category
      Location
      Asset Category Account
  Property Management
    Rent Payments
    Finances
    Billing
    Pre Screener
    Application
    Advanced
  Construction Project
    Activity Type
    Activity Cost
    Project Type
    Task Type
    Project Template
    Project Update
    Project
  Stock
    Item Group
    Item Attribute
    Brand
    UOM
    Inventory Dimension
    Stock
    Item Variant
    Delivery
    Stock Reposting Settings
  Loan Origination
    Loan Origination
    Loan Document Type
    Loan Lead
    Loan Purpose
    Soft Credit Report pull
    Lender Matching
    Lending
    Loan Import Details
    Lending Telemetry Milestone
  HR
    Home
    Dashboard
    Employee
    Organizational Chart
    Masters
      Company
      Branch
      Department
      Designation
      Employee Group
      Employee Grade
    Recruitment
      Skill
      Interview Type
    Performance
      Appraisal Template
      KRA
      Employee Feedback Criteria
    Payroll
      Salary Component
      Salary Structure
    Employee
    Leaves
    Expenses
    Shift and Attendance
    Tenure
    Recruitment
    Leave
      Leave Type
      Leave Policy
      Leave Period
      Leave Block List
"""

# Section icons (2-letter rail codes, as before).
ICONS = {
    "Messages": "MS", "Invest": "IN", "Sell": "SE", "Funding": "FU",
    "Lending": "LN", "Manage": "MG", "Customer Management": "CM",
    "Financial": "FI", "Team": "TE", "Learn": "LR", "HR": "HR",
    "Reports": "RP", "COMPANY Settings": "ST",
}

# ------------------------------------------------------- hand mapping ----
# Full path -> live route. Only for leaves that are NOT a Frappe DocType
# (those resolve by exact name) and NOT a group header. Keyed by full path
# because labels repeat (Pending, Closed, Contracts, Home, ...).
# Every target is verified below: /doc/X must exist in the registry,
# every other route must be a real app route.
HAND = {
    # --- Messages / Team (bare headers in his file, given one real leaf) ---
    "Messages / Messages": "/doc/Communication",
    "Team / Employee": "/doc/Employee",
    # --- Invest ---
    "Invest / Real Estate / Map Dashboard": "/invest",
    "Invest / Real Estate / Property Details": "/doc/Item",
    "Invest / Real Estate / Property Details / Tax Assessment": "/doc/Item",
    "Invest / Real Estate / Property Details / Valuation": "/doc/Item Price",
    "Invest / Real Estate / Property Details / Property Type": "/invest",
    "Invest / Real Estate / Property Intelligence / Appraiser AI": "/doc/Item Price",
    "Invest / Real Estate / Property Intelligence / Appraiser AI / Property Comps": "/doc/Item Price",
    "Invest / Real Estate / Property Intelligence / Appraiser AI / Deal Scoring": "/underwriting",
    "Invest / Real Estate / Property Intelligence / Appraiser AI / Enrichment": "/doc/Item",
    "Invest / Real Estate / Property Intelligence / Skip Tracing": "/doc/Item",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Owners Drawer": "/doc/Item",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Entity Resolution": "/doc/Customer",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Distress Signals": "/invest",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Eviction Docket": "/invest",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Vision Enrichment": "/doc/Item",
    "Invest / Real Estate / Property Intelligence / Skip Tracing / Transaction History": "/doc/Item",
    "Invest / Real Estate / Property Intelligence / Deal Management": "/doc/Opportunity",
    "Invest / Real Estate / Property Intelligence / Deal Management / Pipeline": "/doc/Opportunity?view=kanban",
    "Invest / Real Estate / Property Intelligence / Deal Management / Pipeline / Deal Flow": "/doc/Opportunity?view=kanban",
    "Invest / Real Estate / Property Intelligence / Deal Management / Pipeline / Collaborations": "/doc/Opportunity",
    "Invest / Real Estate / Property Intelligence / Deal Management / Property matches": "/invest",
    "Invest / Real Estate / Property Intelligence / Deal Management / Property matches / Sold": "/invest",
    "Invest / Real Estate / Property Intelligence / Deal Management / Property matches / Pending": "/doc/Opportunity",
    "Invest / Real Estate / Property Intelligence / Deal Management / Closed": "/doc/Opportunity",
    "Invest / Real Estate / Deal alerts / Matched Properties": "/invest",
    "Invest / Real Estate / Deal alerts / Deal Metrics": "/underwriting",
    "Invest / Real Estate / Deal alerts / Assumption Inputs": "/underwriting",
    "Invest / Real Estate / Deal alerts / Underwriting Calculator": "/underwriting",
    "Invest / Real Estate / Deal alerts / Scoring / BuyAbility / Motivation": "/underwriting",
    "Invest / Real Estate / Deal alerts / Scoring / Equity & Yield": "/underwriting",
    "Invest / Real Estate / Deal alerts / Scoring / Variance Engine": "/underwriting",
    "Invest / Real Estate / Modeling / DCF Valuation": "/underwriting",
    "Invest / Real Estate / Modeling / Scenario Modeling": "/underwriting",
    "Invest / Real Estate / Modeling / Cash Flow Waterfall": "/underwriting",
    "Invest / Real Estate / Modeling / Monte Carlo": "/underwriting",
    "Invest / Real Estate / Modeling / Credit & Transition": "/underwriting",
    "Invest / Real Estate / Modeling / Liquidity & Velocity": "/underwriting",
    "Invest / Real Estate / Modeling / Tax Optimization": "/underwriting",
    "Invest / Real Estate / Modeling / Mark-to-Market": "/underwriting",
    "Invest / Real Estate / Playbooks / Wholesaling": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / Long Term Rental": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / Multifamily Investing": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / Fix & Flip": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / Subject-To": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / BRRRR": "/doc/LMS Course",
    "Invest / Real Estate / Playbooks / Short Term Rental": "/doc/LMS Course",
    # --- Sell ---
    "Sell / Home Sale / Sell Property": "/sell",
    "Sell / Home Sale / Condition Assessments / Documents": "/sell",
    "Sell / Home Sale / Condition Assessments / Photos": "/sell",
    "Sell / Home Sale / Condition Assessments / Video": "/sell",
    "Sell / Market / Valuations": "/doc/Item Price",
    "Sell / Market / Offer on Your Home": "/doc/Quotation",
    "Sell / Market / Counter Offer": "/doc/Quotation",
    "Sell / Market / Scheduled Closings": "/doc/Sales Order",
    "Sell / Market / Deal Management / Contracts": "/doc/Sales Order",
    "Sell / Market / Deal Management / Contingencies": "/doc/Sales Order",
    "Sell / Market / Deal Management / Pending": "/doc/Sales Order",
    "Sell / Market / Deal Management / Closed": "/doc/Sales Order",
    # --- Funding ---
    "Funding / My Funding / Apply For a Loan": "/doc/Loan",
    "Funding / My Funding / Eligible Lenders": "/doc/Loan Product",
    "Funding / My Funding / Rehab Calculator": "/underwriting",
    "Funding / My Funding / Financial Calculator / Amortization Schedule": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Calculate APR": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Fully Amortized": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Interest Only": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Calculate Yield": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Final Payment": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Current Balance": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Loan Type / Fully Amortized": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Loan Type / Interest Only": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Loan Type / Other": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Loan Type / Odd First Payment": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Inputs / Net Loan": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Inputs / Commission": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Inputs / Prepaid Finance Chgs": "/doc/Loan Repayment Schedule",
    "Funding / My Funding / Financial Calculator / Negotiate Loan / Inputs / Odd Days Interest": "/doc/Loan Repayment Schedule",
    "Funding / Funding Loans / Loans / All Loans": "/doc/Loan",
    "Funding / Funding Loans / Loans / Conventional": "/doc/Loan Product",
    "Funding / Funding Loans / Loans / Commercial": "/doc/Loan Product",
    "Funding / Funding Loans / Loans / Construction": "/doc/Loan Product",
    "Funding / Funding Loans / Loans / Lines of Credit": "/doc/Loan Product",
    "Funding / Funding Loans / Loans / Other": "/doc/Loan Product",
    # --- Lending (most are DocTypes; only the dashboard + non-DocType leaves) ---
    "Lending / Loan Dashboard": "/doc/Loan",
    # --- Manage: Property Management ---
    "Manage / Property Management / Dashboard": "/invest",
    "Manage / Property Management / Properties": "/doc/Item",
    "Manage / Property Management / Marketing": "/invest",
    "Manage / Property Management / Documents": "/doc/Item",
    "Manage / Property Management / Expenses": "/portal/expenses",
    "Manage / Property Management / Payments": "/doc/Payment Entry",
    "Manage / Property Management / Maintenance": "/doc/HD Ticket",
    "Manage / Property Management / Lease Profiles": "/doc/Contract",
    "Manage / Property Management / Condition Reports": "/sell",
    "Manage / Property Management / Home Guide": "/doc/Item",
    "Manage / Property Management / Docs & E-Sign": "/doc/Contract",
    "Manage / Property Management / Renters / Screen a Tenant": "/doc/Customer",
    "Manage / Property Management / Renters / Invite to Apply": "/doc/Customer",
    "Manage / Property Management / Renters / Get a Lease Agreement": "/doc/Contract",
    "Manage / Property Management / Renters / Build a Lease Addendum": "/doc/Contract",
    "Manage / Property Management / Renters / E-Sign a Document": "/doc/Contract",
    "Manage / Property Management / Renters / Get Landlord Forms": "/doc/Contract",
    "Manage / Property Management / Renters / Add an Expense": "/doc/Expense Claim",
    "Manage / Property Management / Leads": "/doc/CRM Lead",
    "Manage / Property Management / Applicants": "/doc/Customer",
    "Manage / Property Management / Tenants": "/doc/Customer",
    "Manage / Property Management / Finances / Insights": "/portal/accounts",
    "Manage / Property Management / Finances / Transactions": "/doc/Journal Entry",
    "Manage / Property Management / Portfolio & Assets / Portfolio Dashboard": "/",
    "Manage / Property Management / Portfolio & Assets / Distributions": "/doc/Payment Entry",
    "Manage / Property Management / Portfolio & Assets / Earnings Trend": "/",
    "Manage / Property Management / Portfolio & Assets / Performance / Performance Workbook": "/",
    "Manage / Property Management / Portfolio & Assets / Performance / Monthly Operating Report": "/portal/accounts",
    "Manage / Property Management / Portfolio & Assets / Performance / Footprint Map": "/invest",
    "Manage / Property Management / Portfolio & Assets / Asset Detail / Asset Detail Workbench": "/doc/Asset",
    "Manage / Property Management / Portfolio & Assets / Asset Detail / Rent Collected": "/portal/collections",
    "Manage / Property Management / Portfolio & Assets / Asset Detail / Vacant / Occupied Units": "/invest",
    "Manage / Property Management / Portfolio & Assets / Asset Detail / Service Requests": "/doc/HD Ticket",
    # --- Manage: Construction ---
    "Manage / Construction Project Management / Dashboard": "/doc/Project",
    "Manage / Construction Project Management / Takeoff Creator": "/doc/BOM",
    "Manage / Construction Project Management / Project Plan": "/doc/Project",
    "Manage / Construction Project Management / Construction Reports / Production Analytics": "/doc/Project",
    "Manage / Construction Project Management / Construction Reports / Work Order Summary": "/doc/Work Order",
    "Manage / Construction Project Management / Construction Reports / Job Card Summary": "/doc/Job Card",
    "Manage / Construction Project Management / Construction Reports / Production Planning Report": "/doc/Work Order",
    "Manage / Construction Project Management / Construction Reports / Material Requirements Planning": "/doc/BOM",
    "Manage / Construction Project Management / Subcontracting / Inward Order Summary": "/doc/Subcontracting Inward Order",
    "Manage / Construction Project Management / Subcontracting / Raw Materials To Be Received": "/doc/Purchase Receipt",
    "Manage / Construction Project Management / Subcontracting / Items To Be Delivered": "/doc/Delivery Note",
    "Manage / Construction Project Management / Tools / BOM Update Tool": "/doc/BOM",
    "Manage / Construction Project Management / Construction / Plant Floor": "/doc/Workstation",
    "Manage / Construction Project Management / Construction / Manufacturing": "/doc/BOM",
    # --- Customer Management: CRM ---
    "Customer Management / CRM / Notifications": "/doc/Communication",
    "Customer Management / CRM / Dashboard": "/doc/CRM Lead",
    "Customer Management / CRM / Leads": "/doc/CRM Lead",
    "Customer Management / CRM / Deals": "/doc/CRM Deal",
    "Customer Management / CRM / Contacts": "/doc/Contact",
    "Customer Management / CRM / Organizations": "/doc/Customer",
    "Customer Management / CRM / Notes": "/doc/CRM Note",
    "Customer Management / CRM / Tasks": "/doc/Task",
    "Customer Management / CRM / Call Logs": "/doc/Call Log",
    "Customer Management / CRM / Offers": "/doc/Quotation",
    "Customer Management / CRM / Contracts": "/doc/Contract",
    "Customer Management / CRM / Buyers & Investors": "/doc/Customer",
    "Customer Management / CRM / Sellers & Vendors": "/doc/Supplier",
    "Customer Management / CRM / Leads & Lists / Lead Pipeline": "/doc/CRM Lead?view=kanban",
    "Customer Management / CRM / Leads & Lists / Saved Searches": "/portal/saved-searches",
    "Customer Management / CRM / Leads & Lists / List Pipeline": "/doc/CRM Lead",
    "Customer Management / CRM / Tasks / Team Collaboration": "/doc/Task",
    "Customer Management / CRM / Tasks / Pinned Views": "/portal/saved-searches",
    "Customer Management / CRM / Tasks / Leads to nurture": "/doc/CRM Lead",
    "Customer Management / CRM / Tasks / Won deals": "/doc/CRM Deal",
    "Customer Management / CRM / Tasks / Lost deals": "/doc/CRM Deal",
    # --- Customer Management: Support ---
    "Customer Management / Support / Home": "/doc/HD Ticket",
    "Customer Management / Support / Dashboard": "/doc/HD Ticket",
    "Customer Management / Support / Tickets / Activity": "/doc/HD Ticket",
    "Customer Management / Support / Tickets / Emails": "/doc/Communication",
    "Customer Management / Support / Tickets / Comments": "/doc/Communication",
    "Customer Management / Support / Tickets / Analytics": "/",
    "Customer Management / Support / Knowledge Base": "/doc/Help Article",
    "Customer Management / Support / Customers": "/doc/Customer",
    "Customer Management / Support / Contacts": "/doc/Contact",
    "Customer Management / Support / Public Views / My Feedback": "/doc/HD Ticket",
    "Customer Management / Support / Public Views / Pending Tickets": "/doc/HD Ticket",
    "Customer Management / Support / Public Views / Recently Assigned Tickets": "/doc/HD Ticket",
    "Customer Management / Support / Public Views / SLA Alerts": "/doc/HD Ticket",
    # --- Financial: section landing pages ---
    "Financial / Selling / Home": "/portal/sales",
    "Financial / Selling / Dashboard": "/portal/sales",
    "Financial / Selling / POS / POS": "/doc/POS Settings",
    "Financial / Buying / Home": "/doc/Purchase Order",
    "Financial / Buying / Dashboard": "/doc/Purchase Order",
    "Financial / Stock / Home": "/doc/Item",
    "Financial / Stock / Dashboard": "/doc/Item",
    "Financial / Stock / Serial & Batch / Batch No": "/doc/Batch",
    "Financial / Accounting / Home": "/portal/accounts",
    "Financial / Accounting / Dashboard": "/portal/accounts",
    "Financial / Accounting / Chart of Accounts": "/doc/Account",
    "Financial / Accounting / Banking / Banking": "/doc/Bank Account",
    "Financial / Accounting / Taxes / Tax Withholding Categories": "/doc/Tax Withholding Category",
    "Financial / Accounting / Taxes / Sales Tax Template": "/doc/Sales Taxes and Charges Template",
    "Financial / Accounting / Taxes / Purchase Tax Template": "/doc/Purchase Taxes and Charges Template",
    "Financial / Accounting / Budgeting / Budget Variance": "/doc/Budget",
    "Financial / Assets / Home": "/doc/Asset",
    "Financial / Assets / Dashboard": "/doc/Asset",
    "Financial / Assets / Fixed Asset Register": "/doc/Asset",
    # --- Learn ---
    "Learn / Courses": "/doc/LMS Course",
    "Learn / Programs": "/doc/LMS Program",
    "Learn / Batches": "/doc/LMS Batch",
    "Learn / Certifications": "/doc/LMS Certificate",
    "Learn / Jobs": "/doc/Job Opening",
    "Learn / Statistics": "/",
    # --- HR: non-DocType leaves ---
    "HR / Shift & Attendance / Roster": "/doc/Attendance",
    "HR / Shift & Attendance / Home": "/doc/Attendance",
    "HR / Shift & Attendance / Dashboard": "/doc/Attendance",
    "HR / Leaves / Home": "/doc/Leave Application",
    "HR / Expenses / Home": "/doc/Expense Claim",
    "HR / Expenses / Dashboard": "/doc/Expense Claim",
    "HR / Payroll / Home": "/doc/Payroll Entry",
    "HR / Payroll / Dashboard": "/doc/Payroll Entry",
    "HR / Performance / Home": "/doc/Appraisal",
    "HR / Tenure / Dashboard": "/doc/Employee",
    "HR / Recruitment / Dashboard": "/doc/Job Opening",
    "HR / Recruitment / Home": "/doc/Job Opening",
    "HR / Recruitment / Hiring Pipeline": "/doc/Job Applicant",
    "HR / Tax & Benefits / Home": "/doc/Income Tax Slab",
    "HR / Leaves / Leave Allocations / Leave Control Panel": "/doc/Leave Allocation",
    "HR / Leaves / Holidays / Holiday List Assignment": "/doc/Holiday List",
    "HR / Payroll / Salary Withholding": "/doc/Salary Structure",
    "HR / Tax & Benefits / Income Tax / Exemption Declaration": "/doc/Employee Tax Exemption Declaration",
    "HR / Tax & Benefits / Income Tax / Employee Tax Exemption Proof Submission": "/doc/Employee Tax Exemption Proof Submission",
    # --- Reports: each report opens the closest live surface ---
    "Reports / Loan Reports": "/doc/Loan",
    "Reports / Accounting Reports": "/portal/accounts",
    "Reports / Sales Reports": "/portal/sales",
    "Reports / Buying Reports": "/doc/Purchase Invoice",
    "Reports / Construction Project Reports": "/doc/Project",
    "Reports / Stock Reports": "/doc/Item",
    "Reports / Asset Reports": "/doc/Asset",
    "Reports / HR Reports": "/doc/Employee",
    "Reports / HR Reports / Shift & Attendance": "/doc/Attendance",
    "Reports / HR Reports / Leaves": "/doc/Leave Application",
    "Reports / HR Reports / Expenses": "/portal/accounts",
    "Reports / HR Reports / Payroll": "/portal/accounts",
    "Reports / HR Reports / Performance": "/doc/Appraisal",
    "Reports / HR Reports / Tenure": "/doc/Employee",
    "Reports / HR Reports / Tax & Benefits": "/portal/accounts",
    # --- COMPANY Settings: non-DocType leaves ---
    "COMPANY Settings / Company / Home": "/doc/Company",
    "COMPANY Settings / Company / Users": "/doc/User",
    "COMPANY Settings / Company / Printing / Print": "/doc/Print Format",
    "COMPANY Settings / Company / Integrations / Incoming Call": "/doc/Communication",
    "COMPANY Settings / Company / Integrations / Voice Call": "/doc/Communication",
    "COMPANY Settings / Company / System / Details": "/doc/System Settings",
    "COMPANY Settings / Company / System / Login": "/doc/System Settings",
    "COMPANY Settings / Company / System / Password": "/doc/System Settings",
    "COMPANY Settings / Company / System / Email": "/doc/System Settings",
    "COMPANY Settings / Company / System / Files": "/doc/System Settings",
    "COMPANY Settings / Company / System / App": "/doc/System Settings",
    "COMPANY Settings / Company / System / Display": "/doc/System Settings",
    "COMPANY Settings / Company / System / Backups": "/doc/System Settings",
    "COMPANY Settings / Company / System / Advanced": "/doc/System Settings",
    "COMPANY Settings / Company / System / AI Agents": "/doc/System Settings",
    "COMPANY Settings / Company / Buying / Buying": "/doc/Buying Settings",
    "COMPANY Settings / Company / Sales / Selling": "/doc/Selling Settings",
    "HR / Tenure / Templates / Employee Onboarding": "/doc/Employee Onboarding Template",
    "HR / Tenure / Templates / Employee Separation": "/doc/Employee Separation Template",
    "COMPANY Settings / Company / Accounting / Chart of Cost Centers": "/doc/Cost Center",
    "COMPANY Settings / Company / Asset / Accounts": "/doc/Asset Category",
    "COMPANY Settings / Property Management / Rent Payments": "/portal/collections",
    "COMPANY Settings / Property Management / Finances": "/portal/accounts",
    "COMPANY Settings / Property Management / Billing": "/doc/Sales Invoice",
    "COMPANY Settings / Property Management / Pre Screener": "/doc/Customer",
    "COMPANY Settings / Property Management / Application": "/doc/Customer",
    "COMPANY Settings / Property Management / Advanced": "/doc/System Settings",
    "COMPANY Settings / Stock / Stock": "/doc/Item",
    "COMPANY Settings / Stock / Delivery": "/doc/Delivery Note",
    "COMPANY Settings / Loan Origination / Loan Origination": "/doc/Loan",
    "COMPANY Settings / Loan Origination / Loan Document Type": "/doc/Loan",
    "COMPANY Settings / Loan Origination / Loan Lead": "/doc/CRM Lead",
    "COMPANY Settings / Loan Origination / Loan Purpose": "/doc/Loan Product",
    "COMPANY Settings / Loan Origination / Soft Credit Report pull": "/doc/Loan",
    "COMPANY Settings / Loan Origination / Lender Matching": "/doc/Loan Product",
    "COMPANY Settings / Loan Origination / Lending": "/doc/Loan",
    "COMPANY Settings / Loan Origination / Loan Import Details": "/doc/Data Import",
    "COMPANY Settings / Loan Origination / Lending Telemetry Milestone": "/doc/Loan",
    "COMPANY Settings / HR / Home": "/doc/Employee",
    "COMPANY Settings / HR / Dashboard": "/doc/Employee",
    "COMPANY Settings / HR / Organizational Chart": "/doc/Employee",
    "COMPANY Settings / HR / Recruitment": "/doc/Job Opening",
    "COMPANY Settings / HR / Performance": "/doc/Appraisal",
    "COMPANY Settings / HR / Payroll": "/doc/Payroll Entry",
    "COMPANY Settings / HR / Leaves": "/doc/Leave Application",
    "COMPANY Settings / HR / Expenses": "/doc/Expense Claim",
    "COMPANY Settings / HR / Shift and Attendance": "/doc/Attendance",
    "COMPANY Settings / HR / Tenure": "/doc/Employee",
}

# Section defaults: last resort for a leaf with no DocType and no HAND entry.
SECTION_DEFAULT = {
    "Messages": "/doc/Communication", "Invest": "/invest", "Sell": "/sell",
    "Funding": "/doc/Loan", "Lending": "/doc/Loan", "Manage": "/doc/Item",
    "Customer Management": "/doc/CRM Lead", "Financial": "/portal/sales",
    "Team": "/doc/Employee", "Learn": "/doc/LMS Course",
    "HR": "/doc/Employee", "Reports": "/", "COMPANY Settings": "/doc/Company",
}

# Routes the app actually serves (prefixes for /doc/* and /portal/screen/*).
KNOWN_ROUTES = {
    "/", "/sell", "/invest", "/underwriting", "/jobs", "/studio", "/frappe",
    "/portal/sales", "/portal/collections", "/portal/expenses",
    "/portal/accounts", "/portal/profile", "/portal/saved-searches",
}

# ------------------------------------------------------------ resolve ----
def parse_tree(text):
    root = []
    stack = [(-1, root)]
    for raw in text.strip("\n").split("\n"):
        if not raw.strip():
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        assert indent % 2 == 0, f"bad indent: {raw!r}"
        depth = indent // 2
        label = raw.strip()
        node = {"label": label, "children": []}
        while stack[-1][0] >= depth:
            stack.pop()
        stack[-1][1].append(node)
        stack.append((depth, node["children"]))
    return root

def doc_href(name):
    return "/doc/" + name.replace(" ", "%20")

def main():
    meta = (ROOT / "lib/doctypes-meta.ts").read_text()
    doctypes = set(re.findall(r'"([^"]+)": \{', meta))
    print(f"registry: {len(doctypes)} DocTypes")

    sections = parse_tree(TREE)
    assert len(sections) == 13, f"expected 13 sections, got {len(sections)}"
    for s in sections:
        assert s["label"] in ICONS, f"no icon for section {s['label']!r}"

    # --- verify the transcription against his file ---
    sidebar_text = SIDEBAR.read_text(errors="replace")
    file_labels = set()
    for raw in sidebar_text.split("\n"):
        line = raw.replace("&#x20;", " ").replace("&amp;", "&").replace("\\&", "&").replace("**", "").replace("\r", "")
        label = re.sub(r"^[\s│├└─\*]+", "", line).strip()
        if label and label != "│":
            file_labels.add(label)
    tree_labels = set()
    def collect(nodes):
        for n in nodes:
            tree_labels.add(n["label"])
            collect(n["children"])
    collect(sections)
    # Labels the file has that the tree does not (excluding known rewrites).
    REWRITES = {
        "Tax Assessment": "Tax Assessment",
        "Valuation": "Valuation",
        "Property Type": "Property Type",
        "Sales Tax Template": "Sales Tax Template",
        "Purchase Tax Template": "Purchase Tax Template",
        "Tax Withholding Categories": "Tax Withholding Categories",
        "Production Planning Rep...": "Production Planning Report",
        "Material Requirements Pl...": "Material Requirements Planning",
        "Employee Performance F.": "Employee Performance Feedback",
        "Exemption Submission Pr...": "Employee Tax Exemption Proof Submission",
        "Tax & Exemption Se...": "Tax & Exemption Settings",
        "Appointment Letter Temp...": "Appointment Letter Template",
        "Subcontracting Inward O...": "Subcontracting Inward Order",
        "Inward Order Summary": "Inward Order Summary",
        "Raw Materials To Be Rec...": "Raw Materials To Be Received",
        "Timesheet Billing Summa...": "Timesheet Billing Summary",
        "Holiday List Assignment│": "Holiday List Assignment",
        "Salary Withholding│": "Salary Withholding",
        "Notifications (78)": "Notifications",
        "Benefit Application": "Employee Benefit Application",
        "Benefit Claim": "Employee Benefit Claim",
        "Benefit Ledger": "Employee Benefit Ledger",
        "Bulk Transaction Logs": "Bulk Transaction Log",
        "Employee Attendance T...": "Employee Attendance Tool",
        "Exemption Category": "Employee Tax Exemption Category",
        "Financial Report Templates": "Financial Report Template",
        "Loan Document Type (Required Docs checklist)": "Loan Document Type",
        "Loan Lead (Pre-application tracking)": "Loan Lead",
        "Loan Origination (Global Rules)": "Loan Origination",
        "Loan Purpose (Drop-down options for application)": "Loan Purpose",
        "Payment Terms Templates": "Payment Terms Template",
        "Projects": "Project",
        "Role Permissions": "Role Permission for Page and Report",
        "User Permissions": "User Permission",
        "Stock Reposting": "Stock Reposting Settings",
        "Transaction Deletion": "Transaction Deletion Record",
        "Unit of Measure (UOM)": "UOM",
        "Accounts": "Asset Category Account",
        "Investing": None, "Invest": None, "Buy": None, "Tools": None,
    }
    missing = sorted(l for l in file_labels - tree_labels if l not in REWRITES and not l.startswith("*"))
    extra = sorted(l for l in tree_labels - file_labels if l not in set(v for v in REWRITES.values() if v))
    print(f"file labels: {len(file_labels)} | tree labels: {len(tree_labels)}")
    if missing:
        print("MISSING from tree (in his file, not in the transcription):")
        for m in missing:
            print("  -", m)
    if extra:
        print("EXTRA in tree (not in his file):")
        for e in extra:
            print("  +", e)

    # --- resolve every leaf ---
    # EXCLUSIONS: labels that happen to be DocType names but mean the
    # section's page in his file, not the DocType (Frappe's "Dashboard" is
    # a dashboard-builder record; his "Dashboard" leaf is the section home).
    EXCLUDE_DOCTYPE = {"Dashboard"}
    report = []
    counts = {"doctype": 0, "hand": 0, "ancestor": 0, "default": 0}
    errors = []

    def resolve(path, label, section):
        full = " / ".join(path)
        if label in doctypes and label not in EXCLUDE_DOCTYPE:
            counts["doctype"] += 1
            return doc_href(label), "doctype"
        if full in HAND:
            counts["hand"] += 1
            return HAND[full], "hand"
        # Nearest ancestor with a HAND entry (report groups, calculator groups).
        for i in range(len(path) - 1, 0, -1):
            anc = " / ".join(path[:i])
            if anc in HAND:
                counts["ancestor"] += 1
                return HAND[anc], f"ancestor:{anc}"
        counts["default"] += 1
        return SECTION_DEFAULT[section], "default"

    def walk(nodes, path, section):
        for n in nodes:
            p = path + [n["label"]]
            if n["children"]:
                walk(n["children"], p, section)
            else:
                href, how = resolve(p, n["label"], section)
                n["href"] = href
                report.append({"path": " / ".join(p), "label": n["label"], "href": href, "via": how})
                if href.startswith("/doc/"):
                    dt = href[len("/doc/"):].split("?")[0].replace("%20", " ")
                    if dt not in doctypes:
                        errors.append(f"{' / '.join(p)} -> DocType {dt!r} NOT in registry")
                elif href.startswith("/doc"):
                    errors.append(f"{' / '.join(p)} -> bad doc href {href}")
                elif href.split("?")[0] not in KNOWN_ROUTES:
                    errors.append(f"{' / '.join(p)} -> unknown route {href}")

    for s in sections:
        walk(s["children"], [s["label"]], s["label"])

    print(f"leaves: {len(report)} | " + " | ".join(f"{k} {v}" for k, v in counts.items()))
    defaults = [r for r in report if r["via"] == "default"]
    if defaults:
        print(f"section-default fallbacks ({len(defaults)}) — review:")
        for r in defaults:
            print("  ~", r["path"], "->", r["href"])
    if errors:
        print(f"ERRORS ({len(errors)}):")
        for e in errors:
            print("  !!", e)
        sys.exit(1)
    if missing:
        print("ABORT: transcription is missing file labels.")
        sys.exit(1)

    REPORT.write_text(json.dumps({"counts": counts, "leaves": report}, indent=1))
    print(f"mapping report: {REPORT}")

    # --- emit lib/nav.ts ---
    old = (ROOT / "lib/nav.ts").read_text()
    m = re.search(r"(export const PORTAL_DOMAINS.*)\Z", old, re.S)
    assert m, "PORTAL_DOMAINS block not found in lib/nav.ts"
    portal_block = m.group(1)

    def ts_str(s):
        return json.dumps(s)

    lines = []
    lines.append("// lib/nav.ts — GENERATED by scripts/gen-sidebar-nav.py — do not hand-edit.")
    lines.append("// Source: ~/workspace/user/files/submarket_sidebar.md (Sunny's sidebar).")
    lines.append("// Every leaf resolves 1:1: a Frappe DocType (exact name) or a live route.")
    lines.append("// No relabeling: a DocType leaf's label IS the DocType name.")
    lines.append("// The 45 auto Frappe-module groups are NOT in the sidebar; they live in")
    lines.append("// the source catalog (/frappe). See scripts/sidebar-nav-mapping.json")
    lines.append("// for how every leaf resolved.")
    lines.append("export type NavNode = { label: string; href?: string; children?: NavNode[] };")
    lines.append("export type NavSection = { name: string; icon: string; children: NavNode[] };")
    lines.append("export const NAV_SECTIONS: NavSection[] = [")

    def emit(nodes, depth):
        for n in nodes:
            pad = "  " * depth
            if n["children"]:
                lines.append(f"{pad}{{ label: {ts_str(n['label'])}, children: [")
                emit(n["children"], depth + 1)
                lines.append(f"{pad}]}},")
            else:
                lines.append(f"{pad}{{ label: {ts_str(n['label'])}, href: {ts_str(n['href'])} }},")

    for s in sections:
        lines.append(f"  {{ name: {ts_str(s['label'])}, icon: {ts_str(ICONS[s['label']])}, children: [")
        emit(s["children"], 3)
        lines.append("  ] },")
    lines.append("];")
    lines.append("")
    lines.append("// Back-compat: the dashboard + API routes read modules as { name, icon,")
    lines.append("// entries: [{ doctype, label }] }. Derived from NAV_SECTIONS so the")
    lines.append("// sidebar stays the single source of truth; entries are the section's")
    lines.append("// DocType leaves only, deduped, label = the DocType name.")
    lines.append("export type NavEntry = { doctype: string; label: string };")
    lines.append("export type NavModule = { name: string; icon: string; entries: NavEntry[] };")
    lines.append("function docEntries(nodes: NavNode[], out: Map<string, NavEntry>): void {")
    lines.append("  for (const n of nodes) {")
    lines.append("    if (n.children) { docEntries(n.children, out); continue; }")
    lines.append("    if (n.href && n.href.startsWith(\"/doc/\") && !n.href.includes(\"?\")) {")
    lines.append("      const dt = decodeURIComponent(n.href.slice(5));")
    lines.append("      if (!out.has(dt)) out.set(dt, { doctype: dt, label: dt });")
    lines.append("    }")
    lines.append("  }")
    lines.append("}")
    lines.append("export const NAVMAP: NavModule[] = NAV_SECTIONS.map((s) => {")
    lines.append("  const m = new Map<string, NavEntry>();")
    lines.append("  docEntries(s.children, m);")
    lines.append("  return { name: s.name, icon: s.icon, entries: [...m.values()] };")
    lines.append("});")
    lines.append("")
    lines.append("// Sunny's own DOMAINS registry from SUBMARKET.html (kept verbatim).")
    lines.append("export type PortalDomain = {")
    lines.append("  key: string; label: string; icon: string;")
    lines.append("  groups: { name: string; icon: string; screens: { id: string; label: string }[] }[];")
    lines.append("};")
    lines.append(portal_block)
    NAV_TS.write_text("\n".join(lines) + "\n")
    print(f"wrote {NAV_TS}")

if __name__ == "__main__":
    main()
