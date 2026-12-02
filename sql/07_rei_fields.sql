-- 07: Real-estate fields that had physical columns but no Desk docfield,
-- and an Item default so a property never needs a stock-style item group.
insert into app_docfield (doctype, fieldname, label, fieldtype, options, reqd, in_list_view, idx, depends_on, mandatory_depends_on, read_only_depends_on, fetch_from, fetch_if_empty, default_value, description, hidden, read_only, in_standard_filter, collapsible) values
  ('Item', 'distress_flags', 'Distress Signals', 'MultiSelectList', E'pre_foreclosure\nvacant\nhigh_equity\nauction\nreo\nlien\nprice_drop\neviction\nprobate\ntax_delinquent', false, false, 9011, 'eval:doc.item_type=="property"', '', '', '', false, '', 'Used by the property map and Find Deals filters.', false, false, false, false)
on conflict (tenant_id, doctype, fieldname) do nothing;

-- Loan Application: the deal a real-estate borrower is financing. No
-- physical columns — stored in custom_fields (see lib/meta.ts tableColumns).
insert into app_docfield (doctype, fieldname, label, fieldtype, options, reqd, in_list_view, idx, depends_on, mandatory_depends_on, read_only_depends_on, fetch_from, fetch_if_empty, default_value, description, hidden, read_only, in_standard_filter, collapsible) values
  ('Loan Application', 'deal_section', 'Property & Deal', 'Section Break', '', false, false, 9100, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'property', 'Property', 'Link', 'Item', false, false, 9101, '', '', '', '', false, '', 'The property (Item, type property) securing the loan.', false, false, false, false),
  ('Loan Application', 'collateral_address', 'Collateral Address', 'Data', '', false, true, 9102, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'property_type', 'Property Type', 'Select', E'single_family\ntownhouse\ncondo\nduplex\ntriplex\nquadplex\nmultifamily_small\nmultifamily_institutional\nmixed_use\nretail_strip\noffice\nindustrial_warehouse\nland', false, false, 9103, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'deal_col', '', 'Column Break', '', false, false, 9104, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'purchase_price_cents', 'Purchase Price', 'Currency', '', false, false, 9105, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'rehab_budget_cents', 'Rehab Budget', 'Currency', '', false, false, 9106, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'arv_cents', 'After Repair Value', 'Currency', '', false, false, 9107, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'monthly_rent_cents', 'Monthly Rent', 'Currency', '', false, false, 9108, '', '', '', '', false, '', 'Rental / DSCR loans', false, false, false, false),
  ('Loan Application', 'borrower_section', 'Borrower Profile', 'Section Break', '', false, false, 9110, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'entity_name', 'Borrowing Entity', 'Data', '', false, false, 9111, '', '', '', '', false, '', 'LLC or corporation taking title, if any.', false, false, false, false),
  ('Loan Application', 'credit_score_range', 'Credit Score', 'Select', E'760+\n720-759\n680-719\n640-679\n600-639\nBelow 600', false, false, 9112, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'borrower_col', '', 'Column Break', '', false, false, 9113, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'deals_last_24_months', 'Deals in Last 24 Months', 'Int', '', false, false, 9114, '', '', '', '', false, '', '', false, false, false, false),
  ('Loan Application', 'target_close_date', 'Target Closing Date', 'Date', '', false, false, 9115, '', '', '', '', false, '', '', false, false, false, false)
on conflict (tenant_id, doctype, fieldname) do nothing;

-- Sensible default so Loans booked without a program still validate.
update app_docfield set default_value = 'equal_installments'
 where doctype in ('Loan','Loan Product') and fieldname = 'amortization_type' and coalesce(default_value,'') = '';
