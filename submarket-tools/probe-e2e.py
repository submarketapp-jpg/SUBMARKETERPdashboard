#!/usr/bin/env python3
"""End-to-end probe for the Submarket Operations Workspace (local preview).
Exercises the real API against the local Postgres: health, workspace,
lead->deal, item, quotation submit->convert, expense approve, underwriting,
jobs. Money-doc submit is expected to FAIL CLOSED (LEDGER_DATABASE_URL
unset) — that failure is asserted as correct behavior.
Usage: python3 scripts/probe-e2e.py  (dev server must be up on :5177)
"""
import json, sys, time, urllib.request

BASE = "http://127.0.0.1:5177"
PASS = FAIL = 0
CTX = {}
RUN = str(int(time.time()))[-6:]  # unique per run: probe rows never collide

def call(method, path, body=None, expect=200):
    global PASS, FAIL
    req = urllib.request.Request(
        BASE + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"x-workspace": "submarket", "content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read() or b"{}")
            code = r.status
    except urllib.error.HTTPError as e:
        data = json.loads(e.read() or b"{}")
        code = e.code
    ok = code == expect
    label = f"{method} {path} -> {code}"
    if ok:
        PASS += 1
        print(f"PASS {label}")
    else:
        FAIL += 1
        print(f"FAIL {label} (expected {expect}): {json.dumps(data)[:300]}")
    return data, code

def check(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"PASS {name}")
    else:
        FAIL += 1
        print(f"FAIL {name} {detail}")

d, _ = call("GET", "/api/health")
check("health ok", d.get("ok") is True, str(d))

d, _ = call("GET", "/api/workspace")
check("workspace is Submarket tenant", d.get("tenant_id") == "94dcac61-ceea-487a-996b-b66941135e83", str(d))

d, _ = call("GET", "/api/workspace/navigation")
check("nav: 13 sections / 143 portal screens", d.get("counts", {}).get("modules") == 13 and d.get("counts", {}).get("portal_screens") == 143, str(d.get("counts")))

d, _ = call("GET", "/api/catalog")
check("catalog: 1322 doctypes, 26 virtual", d.get("total") == 1322 and d.get("virtual") == 26, str({k: d.get(k) for k in ("total", "virtual")}))

# --- Desk behavior layer (2026-11-30 fix) ---
d, _ = call("GET", "/api/meta/Sales%20Invoice")
si_fields = d.get("fields", [])
check("meta: Sales Invoice has 235 fields incl layout", len(si_fields) == 235, str(len(si_fields)))
check("meta: Sales Invoice has 76 layout rows", sum(1 for f in si_fields if f["fieldtype"] in ("Tab Break","Section Break","Column Break","HTML","Button")) == 76, str(sum(1 for f in si_fields if f["fieldtype"] in ("Tab Break","Section Break","Column Break","HTML","Button"))))
check("meta: Sales Invoice has 55 depends_on fields", sum(1 for f in si_fields if f.get("depends_on")) == 55, str(sum(1 for f in si_fields if f.get("depends_on"))))
check("meta: Sales Invoice has 11 Desk actions", len(d.get("actions", [])) == 11, str(len(d.get("actions", []))))
check("meta: Sales Invoice route_new_doc actions have targets", all(a.get("target_doctype") for a in d.get("actions", []) if a.get("action_type") == "route_new_doc"), str([a for a in d.get("actions", []) if a.get("action_type") == "route_new_doc"]))
d, _ = call("GET", "/api/meta/Loan")
check("meta: Loan has 21 link pills", len(d.get("links", [])) == 21, str(len(d.get("links", []))))
check("meta: Loan doc_events present (lending hooks)", len(d.get("doc_events", [])) > 0, str(len(d.get("doc_events", []))))
d, _ = call("GET", "/api/frappe/sidebars")
check("sidebars: 37 Desk workspaces from DB", d.get("db_workspace_count") == 37, str(d.get("db_workspace_count")))
d, _ = call("GET", "/api/meta/Item")
check("meta: Item is_tree false / default_view empty", d.get("is_tree") is False, str(d.get("is_tree")))

# --- Company + Employee (needed by Quotation / Expense Claim) ---
d, _ = call("GET", "/api/doc/Company?name=Submarket")
if not d.get("rows"):
    d, _ = call("POST", "/api/doc/Company", {"company_name": "Submarket", "abbr": "SM", "default_currency": "USD", "country": "United States", "valuation_method": "FIFO"})
    check("company created", bool((d.get("doc") or {}).get("name")), str(d))
else:
    check("company exists", True)

# --- Lead -> Deal ---
d, _ = call("POST", "/api/doc/CRM%20Lead", {"first_name": "Test", "last_name": "Seller", "email": f"probe-seller-{RUN}@example.com", "organization": "Probe Holdings LLC", "source": "Probe", "status": "New"})
lead = (d.get("doc") or {}).get("name")
check("lead created", bool(lead), str(d))
if lead:
    d, _ = call("POST", f"/api/doc/CRM%20Lead/{lead}/convert")
    check("lead converted to deal", bool((d.get("deal") or {}).get("name")), str(d)[:300])
    CTX["deal"] = (d.get("deal") or {}).get("name")
    d2, _ = call("POST", f"/api/doc/CRM%20Lead/{lead}/convert")
    check("lead convert is idempotent (same deal)", (d2.get("deal") or {}).get("name") == CTX["deal"], str(d2)[:200])

# --- Item (property) ---
d, _ = call("POST", "/api/doc/Item", {"item_code": f"PROP-412-POPLAR-{RUN}", "item_name": "412 Poplar Ave", "item_type": "property", "item_group": "Properties", "stock_uom": "Nos", "property_type": "Single Family", "parcel_apn": "078008-00086", "address": "412 Poplar Ave", "city": "Memphis", "state": "TN", "zip": "38105", "beds": 3, "baths": 2, "sqft": 1450, "list_price_cents": 18500000, "arv_cents": 24000000, "repair_estimate_cents": 3500000})
item = (d.get("doc") or {}).get("name")
check("property item created", bool(item), str(d))
CTX["item"] = item

# --- Minimal chart (an invoice line needs an income account + cost center;
#     the invoice itself needs the company's default receivable account).
#     Account / Cost Center have no autoname in Frappe — the caller supplies
#     the name, so it is sent explicitly. Idempotent: skips what exists.
def ensure(doctype, name, payload):
    d, _ = call("GET", f"/api/doc/{doctype}?name={urllib.request.quote(name)}")
    if d.get("rows"):
        check(f"{name} exists", True)
        return
    d, _ = call("POST", f"/api/doc/{doctype}", {"name": name, **payload})
    check(f"{name} created", bool((d.get("doc") or {}).get("name")), str(d))

ensure("Account", "Income", {"account_name": "Income", "account_type": "Income", "company": "Submarket", "parent_account": "Submarket", "is_group": True})
ensure("Account", "Sales", {"account_name": "Sales", "account_type": "Income", "company": "Submarket", "parent_account": "Income"})
ensure("Account", "Debtors", {"account_name": "Debtors", "account_type": "Receivable", "company": "Submarket", "parent_account": "Submarket", "is_group": False})
ensure("Cost%20Center", "Main", {"cost_center_name": "Main", "parent_cost_center": "Submarket", "company": "Submarket"})
d, _ = call("PATCH", "/api/doc/Company/Submarket", {"default_receivable_account": "Debtors", "default_income_account": "Sales", "cost_center": "Main"})
check("company defaults set", not d.get("error"), str(d))

# --- Quotation -> submit -> convert ---
# The customer must exist as a row: the invoice submit validates the link.
# The Customer's NAME is its generated code — the Quotation's party_name
# must carry that code, not the display name.
d, _ = call("GET", "/api/doc/Customer?customer_name=Probe%20Holdings%20LLC")
if d.get("rows"):
    CTX["customer"] = d["rows"][0]["name"]
else:
    d, _ = call("POST", "/api/doc/Customer", {"customer_name": "Probe Holdings LLC", "customer_type": "Company", "is_buyer": True, "is_seller": False, "is_bird_dog": False, "is_borrower": False, "is_investor": False})
    check("customer created", bool((d.get("doc") or {}).get("name")), str(d))
    CTX["customer"] = (d.get("doc") or {}).get("name")

if item:
    d, _ = call("POST", "/api/doc/Quotation", {"quotation_to": "Customer", "party_name": CTX.get("customer"), "company": "Submarket", "transaction_date": "2026-11-30", "valid_till": "2026-12-30", "order_type": "Sales", "currency": "USD", "conversion_rate": 1, "selling_price_list": "Standard Selling", "price_list_currency": "USD", "plc_conversion_rate": 1, "deal_type": "wholesale_assignment", "items": [{"item_code": item, "qty": 1, "rate": 18500000, "amount": 18500000, "income_account": "Sales", "cost_center": "Main"}], "grand_total": 18500000, "status": "Draft"})
    q = (d.get("doc") or {}).get("name")
    check("quotation created", bool(q), str(d))
    if q:
        d, _ = call("POST", f"/api/doc/Quotation/{q}/submit")
        check("quotation submitted", (d.get("doc") or {}).get("docstatus") == 1, str(d)[:300])
        d, _ = call("POST", f"/api/doc/Quotation/{q}/convert")
        check("quotation converted to order+invoice", bool((d.get("salesOrder") or {}).get("name")) and bool((d.get("salesInvoice") or {}).get("name")), str(d)[:300])
        CTX["invoice"] = (d.get("salesInvoice") or {}).get("name")
        d2, _ = call("POST", f"/api/doc/Quotation/{q}/convert")
        check("quotation convert is idempotent", (d2.get("salesOrder") or {}).get("name") == (d.get("salesOrder") or {}).get("name"), str(d2)[:200])

# --- Desk behavior: mapped-doc create + connection pills ---
d, _ = call("POST", "/api/doc/Delivery%20Note/map-from", {"source_doctype": "Sales Invoice", "source_name": "ACC-SINV-2026-00001"})
dn = (d.get("doc") or {}).get("name")
check("map-from: Sales Invoice -> Delivery Note created", bool(dn), str(d))
if dn:
    d2, _ = call("GET", f"/api/doc/Delivery%20Note/{dn}")
    items = (d2.get("children") or {}).get("items") or []
    check("map-from: DN item back-references the invoice", any((i or {}).get("against_sales_invoice") == "ACC-SINV-2026-00001" for i in items), str(items))
d, _ = call("GET", "/api/doc/Sales%20Invoice/ACC-SINV-2026-00001/connections")
conns = {c.get("link_doctype"): c.get("count") for c in d.get("connections", [])}
check("connections: Delivery Note pill counts the mapped DN", (conns.get("Delivery Note") or 0) >= 1, str(conns))
check("connections: no null counts on Sales Invoice pills", all(c.get("count") is not None for c in d.get("connections", [])), str(d.get("connections")))

# --- Money submit fails closed (no ledger bridge configured) ---
if CTX.get("invoice"):
    d, code = call("POST", f"/api/doc/Sales%20Invoice/{CTX['invoice']}/submit", expect=400)
    check("invoice submit fails closed without ledger", "Ledger bridge" in str(d.get("error", "")), str(d)[:300])

# --- Expense claim approve (does NOT post) ---
d, _ = call("POST", "/api/doc/Employee", {"first_name": "Probe", "last_name": f"Employee {RUN}", "employee_name": f"Probe Employee {RUN}", "company": "Submarket", "status": "Active", "gender": "Male", "date_of_birth": "1990-01-01", "date_of_joining": "2026-01-01"})
emp = (d.get("doc") or {}).get("name")
check("employee created", bool(emp), str(d))
if emp:
    d, _ = call("POST", "/api/doc/Expense%20Claim", {"employee": emp, "posting_date": "2026-11-30", "company": "Submarket", "currency": "USD", "exchange_rate": 1, "approval_status": "Pending", "expenses": [{"expense_type": "Travel", "amount": 5000, "sanctioned_amount": 5000}], "total_claimed_amount": 5000, "total_sanctioned_amount": 5000, "status": "Draft"})
    claim = (d.get("doc") or {}).get("name")
    check("expense claim created", bool(claim), str(d))
    if claim:
        d, _ = call("POST", f"/api/doc/Expense%20Claim/{claim}/approve")
        check("expense claim approved", (d.get("doc") or {}).get("approval_status") == "Approved", str(d)[:300])

# --- Underwriting ---
d, _ = call("POST", "/api/doc/Opportunity", {"opportunity_from": "Lead", "party_name": "Probe Holdings LLC", "status": "Open", "company": "Submarket", "transaction_date": "2026-11-30", "opportunity_amount": 18500000, "offer_cents": 15000000, "arv_cents": 24000000, "deal_type": "wholesale_assignment", "items": [{"item_code": CTX.get("item"), "qty": 1, "rate": 18500000, "amount": 18500000}]})
opp = (d.get("doc") or {}).get("name")
if opp:
    d, _ = call("POST", "/api/underwriting", {"opportunity": opp})
    check("underwriting MAO = ARV*0.7 - repairs", d.get("mao_cents") == 24000000 * 0.7 - 3500000, str(d)[:300])

# --- Jobs: closing review ---
if opp:
    d, _ = call("POST", "/api/jobs", {"kind": "closing_review", "payload": {"opportunity": opp}})
    job = (d.get("job") or {}).get("id")
    check("closing review job queued", bool(job), str(d))
    if job:
        d, _ = call("POST", "/api/jobs/run", {"job_id": job})
        check("closing review ran", bool(d.get("result")), str(d)[:300])

# --- Dashboard reflects the created rows ---
d, _ = call("GET", "/api/dashboard?days=30")
check("dashboard counts live rows", d.get("leads", {}).get("total", 0) >= 1 and d.get("properties", {}).get("properties", 0) >= 1, str(d)[:300])

# --- Invest: property cards from live Item rows + facets ---
d, _ = call("GET", "/api/invest/properties")
rows = d.get("rows", [])
check("invest properties lists the probe property", d.get("total", 0) >= 1 and any(r.get("item_name") == "412 Poplar Ave" for r in rows), str(d)[:300])
facets = d.get("facets", {})
check("invest facets carry live counts", any(v.get("value") == "Single Family" and v.get("count", 0) >= 1 for v in facets.get("property_type", [])), str(facets)[:300])
d, _ = call("GET", "/api/invest/properties?property_type=Single%20Family")
check("invest facet filter narrows", d.get("total", 0) >= 1, str(d)[:200])
d, _ = call("GET", "/api/invest/properties?property_type=NoSuchType")
check("invest facet filter empties honestly", d.get("total", 0) == 0, str(d)[:200])
d, _ = call("GET", "/api/invest/properties?min_price=100000&max_price=200000")
check("invest price band finds the $185,000 property", d.get("total", 0) >= 1, str(d)[:200])
d, _ = call("GET", "/api/invest/properties?min_price=999999")
check("invest price band excludes above it", d.get("total", 0) == 0, str(d)[:200])
d, _ = call("GET", "/api/invest/properties?q=Poplar")
check("invest search finds the property", d.get("total", 0) >= 1, str(d)[:200])

# --- TopBar dropdown sources: catalog search + doc search ---
d, _ = call("GET", "/api/catalog?q=Loan")
check("catalog search finds Loan DocTypes", any(r.get("name") == "Loan" for r in d.get("rows", [])), str(d)[:200])
d, _ = call("GET", "/api/doc/Opportunity?party_name=Probe%20Holdings%20LLC")
check("doc search finds the probe deal", d.get("total", 0) >= 1, str(d)[:200])

# --- Pages render (raw HTML, not JSON) ---
def page_ok(path):
    req = urllib.request.Request(BASE + path, headers={"x-workspace": "submarket"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode(errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
for path, needle in [
    # Client pages SSR the shell (sidebar + topbar); rows load client-side
    # and are covered by the API checks above + the screenshot pass.
    ("/invest", "Submarket"),
    ("/", "Submarket"),
    ("/doc/Item", "Item"),
]:
    code, html = page_ok(path)
    check(f"page {path} renders", code == 200 and needle in html, f"status {code}")

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
