// lib/reference.ts — master data every workspace shares (units, item
// groups, currencies, payment modes, CRM statuses…). It lives once in the
// reference workspace; lookups and Link validation read it alongside the
// caller's own rows, so a new personal workspace works on day one.
export const REFERENCE_TENANT = "94dcac61-ceea-487a-996b-b66941135e83";
export const SHARED_REFERENCE_TABLES = new Set(["uom", "price_list", "mode_of_payment", "item_group", "currency", "crm_lead_status", "crm_deal_status", "country", "loan_product", "loan_security_type", "hd_ticket_status", "hd_ticket_priority", "hd_ticket_type", "customer_group", "supplier_group", "territory"]);
