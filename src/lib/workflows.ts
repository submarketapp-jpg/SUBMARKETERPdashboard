// lib/workflows.ts — the business workflows: lead conversion, quote-to-cash,
// expense approval, POS open/close. Each runs in one transaction, is
// idempotent where a repeat would duplicate a record, and writes an audit row.
// Field names are the real Frappe fields (verified against doctypes.json);
// every optional link is resolved at runtime from the field's own options,
// never assumed.
import { PoolClient } from "pg";
import { getFields, knownDocType } from "./meta";
import { getDoc, getChildRows, insertDoc, updateDoc, audit } from "./doc";

async function fieldOptions(
  client: PoolClient,
  tenantId: string,
  doctype: string,
  fieldname: string
): Promise<{ fieldtype: string; options: string } | null> {
  const fields = await getFields(tenantId, doctype);
  const f = fields.find((x) => x.fieldname === fieldname);
  return f ? { fieldtype: f.fieldtype, options: f.options } : null;
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// CRM Deal.status is a required Link to CRM Deal Status. Carry the lead's
// status when a matching deal status row exists, else 'New', else the
// first status row. Throws when the table is empty (seed it first).
async function resolveDealStatus(
  client: PoolClient,
  tenantId: string,
  leadStatus: string | null
): Promise<string> {
  if (leadStatus) {
    const { rows } = await client.query(
      `select name from crm_deal_status where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, leadStatus]
    );
    if (rows.length > 0) return rows[0].name as string;
  }
  const { rows } = await client.query(
    `select name from crm_deal_status where tenant_id = $1 and name = 'New' limit 1`,
    [tenantId]
  );
  if (rows.length > 0) return "New";
  const { rows: any } = await client.query(
    `select name from crm_deal_status where tenant_id = $1 order by creation asc limit 1`,
    [tenantId]
  );
  if (any.length > 0) return any[0].name as string;
  throw new Error(
    "Cannot convert lead: CRM Deal Status has no rows — seed the deal statuses first"
  );
}

// ---------- CRM: Lead -> Deal ----------
export async function convertLeadToDeal(
  client: PoolClient,
  tenantId: string,
  leadName: string
): Promise<{
  deal: Record<string, unknown>;
  organization: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  reused: boolean;
}> {
  const lead = await getDoc(client, tenantId, "CRM Lead", leadName);
  if (!lead) throw new Error(`CRM Lead ${leadName} not found`);
  // Idempotent: a converted lead returns its deal.
  if (lead.converted) {
    const { rows } = await client.query(
      `select * from crm_deal where tenant_id = $1 and lead = $2 order by creation desc limit 1`,
      [tenantId, leadName]
    );
    if (rows.length > 0) {
      return { deal: rows[0], organization: null, contact: null, reused: true };
    }
  }
  // The CRM controller validates email + uniqueness before saving a lead;
  // conversion enforces the same rules here.
  if (lead.email && !validEmail(String(lead.email))) {
    throw new Error(`Cannot convert: lead email ${lead.email} is not a valid email address`);
  }
  if (lead.email) {
    const { rows } = await client.query(
      `select name from crm_lead where tenant_id = $1 and email = $2 and name <> $3 limit 1`,
      [tenantId, lead.email, leadName]
    );
    if (rows.length > 0) {
      throw new Error(
        `Cannot convert: another lead (${rows[0].name}) already uses email ${lead.email}`
      );
    }
  }
  // Organization: lead.organization is Data (a name, not a link). Reuse a
  // CRM Organization with the same organization_name, else create one.
  let organization: Record<string, unknown> | null = null;
  const orgName = typeof lead.organization === "string" ? lead.organization.trim() : "";
  if (orgName) {
    const { rows } = await client.query(
      `select * from crm_organization where tenant_id = $1 and organization_name = $2 limit 1`,
      [tenantId, orgName]
    );
    if (rows.length > 0) {
      organization = rows[0];
    } else {
      organization = await insertDoc(client, tenantId, "CRM Organization", {
        organization_name: orgName,
        website: lead.website ?? null,
        industry: lead.industry ?? null,
      });
    }
  }
  // Contact: CRM Deal.contact is a Link — resolve its target DocType at
  // runtime and create the contact there when the target is a known DocType
  // with first_name/email fields. Otherwise the deal is created without a
  // contact link and the audit says so.
  let contact: Record<string, unknown> | null = null;
  const contactOpt = await fieldOptions(client, tenantId, "CRM Deal", "contact");
  const contactTarget = contactOpt?.options;
  if (contactTarget && knownDocType(contactTarget)) {
    const targetFields = await getFields(tenantId, contactTarget);
    const has = new Set(targetFields.map((f) => f.fieldname));
    if (has.has("first_name") && has.has("email")) {
      const payload: Record<string, unknown> = {
        first_name: lead.first_name,
        last_name: lead.last_name ?? null,
        email: lead.email ?? null,
        phone: lead.mobile_no ?? lead.phone ?? null,
      };
      if (has.has("job_title")) payload.job_title = lead.job_title ?? null;
      if (has.has("organization") && organization) payload.organization = organization.name;
      contact = await insertDoc(client, tenantId, contactTarget, payload);
    }
  }
  const dealPayload: Record<string, unknown> = {
    lead: leadName,
    first_name: lead.first_name,
    last_name: lead.last_name ?? null,
    email: lead.email ?? null,
    mobile_no: lead.mobile_no ?? null,
    source: lead.source ?? null,
    industry: lead.industry ?? null,
    job_title: lead.job_title ?? null,
    phone: lead.phone ?? null,
    organization: organization ? organization.name : null,
    contact: contact ? contact.name : null,
    lead_name: lead.lead_name ?? null,
    // CRM Deal.status is required (Link -> CRM Deal Status). Carry the
    // lead's status when a matching deal status exists, else 'New'.
    status: await resolveDealStatus(client, tenantId, lead.status ? String(lead.status) : null),
  };
  const deal = await insertDoc(client, tenantId, "CRM Deal", dealPayload);
  // Mark the lead converted. The status stays as-is unless a 'Converted'
  // status row exists in the lead-status table (the Link target).
  const statusOpt = await fieldOptions(client, tenantId, "CRM Lead", "status");
  let setStatus: string | null = null;
  if (statusOpt?.options && knownDocType(statusOpt.options)) {
    const t = knownDocType(statusOpt.options)!;
    const { rows } = await client.query(
      `select name from "${t.table}" where tenant_id = $1 and name = 'Converted' limit 1`,
      [tenantId]
    );
    if (rows.length > 0) setStatus = "Converted";
  }
  await client.query(
    `update crm_lead set converted = true${setStatus ? ", status = 'Converted'" : ""}, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, leadName]
  );
  await audit(client, tenantId, "CRM Lead", leadName, "convert", {
    deal: deal.name,
    organization: organization?.name ?? null,
    contact: contact?.name ?? null,
    contact_skipped: contact ? false : `contact target ${contactTarget ?? "?"} has no first_name/email fields`,
  });
  return { deal, organization, contact, reused: false };
}

// ---------- Sales: Quotation -> Sales Order -> Sales Invoice draft ----------
export async function convertQuotationToOrder(
  client: PoolClient,
  tenantId: string,
  quotationName: string
): Promise<{ salesOrder: Record<string, unknown>; salesInvoice: Record<string, unknown>; reused: boolean }> {
  const q = await getDoc(client, tenantId, "Quotation", quotationName);
  if (!q) throw new Error(`Quotation ${quotationName} not found`);
  if (q.docstatus !== 1) {
    throw new Error(`Cannot convert Quotation ${quotationName}: submit it first (docstatus is ${q.docstatus})`);
  }
  // Idempotent: a prior conversion is in the audit log; return it.
  const { rows: prior } = await client.query(
    `select changes from app_audit where tenant_id = $1 and doctype = 'Quotation' and name = $2 and action = 'convert' order by created_at desc limit 1`,
    [tenantId, quotationName]
  );
  if (prior.length > 0) {
    const ch = prior[0].changes as { sales_order?: string; sales_invoice?: string };
    if (ch.sales_order && ch.sales_invoice) {
      const so = await getDoc(client, tenantId, "Sales Order", ch.sales_order);
      const si = await getDoc(client, tenantId, "Sales Invoice", ch.sales_invoice);
      if (so && si) return { salesOrder: so, salesInvoice: si, reused: true };
    }
  }
  // Customer: quotation_to is 'Customer' (or 'Lead'); party_name is the name.
  const customer = q.quotation_to === "Customer" ? q.party_name : null;
  if (!customer) {
    throw new Error(
      `Cannot convert Quotation ${quotationName}: quotation_to is ${q.quotation_to ?? "empty"} — only Customer quotations convert to Sales Orders`
    );
  }
  const items = await getChildRows(client, tenantId, "Quotation", quotationName, "items");
  const taxes = await getChildRows(client, tenantId, "Quotation", quotationName, "taxes");
  const soFields = await getFields(tenantId, "Sales Order");
  const soHas = new Set(soFields.map((f) => f.fieldname));
  const soPayload: Record<string, unknown> = {
    customer,
    customer_name: q.customer_name ?? null,
    company: q.company ?? null,
    transaction_date: q.transaction_date ?? new Date().toISOString().slice(0, 10),
    currency: q.currency ?? null,
    // Pricing context carries over from the quotation (required on the order).
    order_type: q.order_type ?? null,
    conversion_rate: q.conversion_rate ?? 1,
    selling_price_list: q.selling_price_list ?? null,
    price_list_currency: q.price_list_currency ?? null,
    plc_conversion_rate: q.plc_conversion_rate ?? 1,
    items: items.map((r) => stripChildRow(r)),
    taxes: taxes.map((r) => stripChildRow(r)),
    grand_total: q.grand_total ?? null,
    total: q.total ?? null,
    net_total: q.net_total ?? null,
    status: "Draft",
  };
  for (const k of ["deal_type", "acquisition_strategy", "exit_strategy", "offer_cents", "mao_cents", "arv_cents", "assignment_fee_cents", "close_date"]) {
    if (soHas.has(k) && q[k] !== undefined) soPayload[k] = q[k];
  }
  const so = await insertDoc(client, tenantId, "Sales Order", soPayload);
  // debit_to: the company's default receivable account (Frappe's rule).
  // Without a charted receivable account the invoice cannot be created.
  const companyName = q.company as string | null;
  let debitTo: string | null = null;
  if (companyName) {
    const { rows: crows } = await client.query(
      `select default_receivable_account from company where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, companyName]
    );
    debitTo = (crows[0]?.default_receivable_account as string) ?? null;
  }
  if (!debitTo) {
    throw new Error(
      `Cannot convert Quotation ${quotationName}: company ${companyName ?? "?"} has no default receivable account — set Company.default_receivable_account first`
    );
  }
  const siPayload: Record<string, unknown> = {
    customer,
    customer_name: q.customer_name ?? null,
    company: q.company ?? null,
    posting_date: new Date().toISOString().slice(0, 10),
    due_date: q.valid_till ?? null,
    currency: q.currency ?? null,
    conversion_rate: q.conversion_rate ?? 1,
    selling_price_list: q.selling_price_list ?? null,
    price_list_currency: q.price_list_currency ?? null,
    plc_conversion_rate: q.plc_conversion_rate ?? 1,
    debit_to: debitTo,
    items: items.map((r) => stripChildRow(r)),
    taxes: taxes.map((r) => stripChildRow(r)),
    grand_total: q.grand_total ?? null,
    total: q.total ?? null,
    net_total: q.net_total ?? null,
    base_net_total: (q as Record<string, unknown>).base_net_total ?? q.net_total ?? q.grand_total ?? null,
    base_grand_total: (q as Record<string, unknown>).base_grand_total ?? q.grand_total ?? null,
    outstanding_amount: q.grand_total ?? null,
    status: "Draft",
    custom_fields: { source_sales_order: so.name, source_quotation: quotationName },
  };
  const si = await insertDoc(client, tenantId, "Sales Invoice", siPayload);
  // Link the order back to its quotation in custom_fields (no schema change).
  await client.query(
    `update sales_order set custom_fields = custom_fields || $3::jsonb where tenant_id = $1 and name = $2`,
    [tenantId, so.name, JSON.stringify({ source_quotation: quotationName })]
  );
  await audit(client, tenantId, "Quotation", quotationName, "convert", {
    sales_order: so.name,
    sales_invoice: si.name,
  });
  return { salesOrder: so, salesInvoice: si, reused: false };
}

function stripChildRow(r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (["name", "tenant_id", "parent", "parentfield", "parenttype", "docstatus", "owner", "creation", "modified", "modified_by", "idx", "custom_fields", "data"].includes(k)) continue;
    out[k] = v;
  }
  return out;
}

// ---------- HR: Expense Claim approval (approval does NOT post to the ledger) ----------
export async function setExpenseApproval(
  client: PoolClient,
  tenantId: string,
  claimName: string,
  decision: "Approved" | "Rejected"
): Promise<Record<string, unknown>> {
  const claim = await getDoc(client, tenantId, "Expense Claim", claimName);
  if (!claim) throw new Error(`Expense Claim ${claimName} not found`);
  const current = String(claim.approval_status ?? "");
  if (current === decision) return claim;
  const sets: Record<string, unknown> = { approval_status: decision };
  if (decision === "Approved" && !claim.total_sanctioned_amount) {
    sets.total_sanctioned_amount = claim.total_claimed_amount ?? 0;
  }
  const updated = await updateDoc(client, tenantId, "Expense Claim", claimName, sets);
  await audit(client, tenantId, "Expense Claim", claimName, decision === "Approved" ? "approve" : "reject", {
    approval_status: decision,
    note: "Approval does not post to the ledger. Payment posts separately via Payment Entry on submit.",
  });
  return updated;
}

// ---------- POS: open / close register ----------
export async function posOpen(
  client: PoolClient,
  tenantId: string,
  profileName: string,
  balances: { mode_of_payment: string; opening_amount_cents: number }[]
): Promise<Record<string, unknown>> {
  const { rows: open } = await client.query(
    `select name from pos_opening_entry where tenant_id = $1 and pos_profile = $2 and status = 'Open' limit 1`,
    [tenantId, profileName]
  );
  if (open.length > 0) {
    throw new Error(`Register for profile ${profileName} is already open (${open[0].name}). Close it before opening another.`);
  }
  const entry = await insertDoc(client, tenantId, "POS Opening Entry", {
    pos_profile: profileName,
    period_start_date: new Date().toISOString(),
    posting_date: new Date().toISOString().slice(0, 10),
    status: "Open",
    balance_details: balances.map((b) => ({
      mode_of_payment: b.mode_of_payment,
      opening_amount: b.opening_amount_cents,
    })),
  });
  await audit(client, tenantId, "POS Opening Entry", String(entry.name), "create", {
    pos_profile: profileName,
    balances,
  });
  return entry;
}

export async function posClose(
  client: PoolClient,
  tenantId: string,
  openingName: string
): Promise<{ closing: Record<string, unknown>; settlement: Record<string, unknown> }> {
  const opening = await getDoc(client, tenantId, "POS Opening Entry", openingName);
  if (!opening) throw new Error(`POS Opening Entry ${openingName} not found`);
  if (opening.status !== "Open") {
    throw new Error(`POS Opening Entry ${openingName} is ${opening.status}, not Open`);
  }
  const profile = opening.pos_profile as string;
  const since = (opening.period_start_date as string) ?? new Date(0).toISOString();
  const { rows: invoices } = await client.query(
    `select name, grand_total, paid_amount from pos_invoice
      where tenant_id = $1 and pos_profile = $2 and docstatus = 1 and creation >= $3`,
    [tenantId, profile, since]
  );
  let grand = 0;
  let paid = 0;
  let qty = 0;
  const byMode: Record<string, number> = {};
  for (const inv of invoices) {
    grand += Number(inv.grand_total ?? 0);
    paid += Number(inv.paid_amount ?? 0);
    const { rows: items } = await client.query(
      `select coalesce(sum(qty),0) as q from pos_invoice_item where tenant_id = $1 and parent = $2`,
      [tenantId, inv.name]
    );
    qty += Number(items[0]?.q ?? 0);
    const { rows: pays } = await client.query(
      `select mode_of_payment, amount from sales_invoice_payment where tenant_id = $1 and parent = $2`,
      [tenantId, inv.name]
    );
    for (const p of pays) {
      byMode[String(p.mode_of_payment)] =
        (byMode[String(p.mode_of_payment)] ?? 0) + Number(p.amount ?? 0);
    }
  }
  const closing = await insertDoc(client, tenantId, "POS Closing Entry", {
    pos_profile: profile,
    pos_opening_entry: openingName,
    period_start_date: since,
    period_end_date: new Date().toISOString(),
    posting_date: new Date().toISOString().slice(0, 10),
    grand_total: grand,
    net_total: paid,
    total_quantity: qty,
    status: "Draft",
    pos_invoices: invoices.map((i) => ({ pos_invoice: i.name })),
    payment_reconciliation: Object.entries(byMode).map(([mode, amount]) => ({
      mode_of_payment: mode,
      closing_amount: amount,
    })),
  });
  await client.query(
    `update pos_opening_entry set status = 'Closed', pos_closing_entry = $3, modified = now() where tenant_id = $1 and name = $2`,
    [tenantId, openingName, closing.name]
  );
  await audit(client, tenantId, "POS Closing Entry", String(closing.name), "create", {
    pos_opening_entry: openingName,
    invoices: invoices.length,
    grand_total_cents: grand,
    paid_cents: paid,
    by_mode_cents: byMode,
  });
  return {
    closing,
    settlement: { invoices: invoices.length, grand_total_cents: grand, paid_cents: paid, by_mode_cents: byMode },
  };
}
