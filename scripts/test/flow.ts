import { pool } from "../../src/lib/db";
import { setupCompany } from "../../src/lib/setup";
import { insertDoc, getDoc } from "../../src/lib/doc";
import { calculateTotals } from "../../src/lib/totals";
import { submitDocument, cancelDocument } from "../../src/lib/lifecycle";
const T = "94dcac61-ceea-487a-996b-b66941135e83";
(async () => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const co = await c.query("select name from company where tenant_id=$1", [T]);
    if (!co.rows.length) console.log(await setupCompany(c, T, { company_name: "Submarket Holdings LLC", abbr: "SMH" }));
    const cust = await insertDoc(c, T, "Customer", { customer_name: "Test Buyer " + Date.now(), customer_type: "Individual" });
    const inv: Record<string, unknown> = { customer: cust.name, company: "Submarket Holdings LLC", posting_date: "2026-12-01", due_date: "2026-12-31",
      items: [{ item_name: "Assignment fee", qty: 1, rate: 1250000, income_account: "4200 - Assignment Fees - SMH" }],
      taxes: [{ charge_type: "On Net Total", account_head: "2310 - Sales Tax Payable - SMH", rate: 7, description: "Tax" }] };
    await (await import("../../src/lib/totals")).setMissingValues(c, T, "Sales Invoice", inv); calculateTotals("Sales Invoice", inv);
    const si = await insertDoc(c, T, "Sales Invoice", inv);
    const r = await submitDocument(c, T, "Sales Invoice", si.name);
    console.log("SI", si.name, r.doc.grand_total, r.doc.outstanding_amount, r.doc.status);
    const peIn: Record<string, unknown> = { payment_type: "Receive", party_type: "Customer", party: cust.name, company: "Submarket Holdings LLC",
      posting_date: "2026-12-02", paid_from: "1210 - Accounts Receivable (A/R) - SMH", paid_to: "1110 - Operating Checking - SMH", paid_amount: 500000, received_amount: 500000,
      references: [{ reference_doctype: "Sales Invoice", reference_name: si.name, allocated_amount: 500000 }] }; await (await import("../../src/lib/totals")).setMissingValues(c, T, "Payment Entry", peIn); const pe = await insertDoc(c, T, "Payment Entry", peIn);
    await submitDocument(c, T, "Payment Entry", pe.name);
    const after = await getDoc(c, T, "Sales Invoice", si.name);
    console.log("after pay", after?.outstanding_amount, after?.status);
    const gl = await c.query("select account, debit, credit, voucher_type from gl_entry where tenant_id=$1 and voucher_no in ($2,$3) and not is_cancelled", [T, si.name, pe.name]);
    console.table(gl.rows);
    await cancelDocument(c, T, "Payment Entry", pe.name);
    console.log("after cancel", (await getDoc(c, T, "Sales Invoice", si.name))?.outstanding_amount);
    await c.query("commit");
  } catch (e) { await c.query("rollback"); console.error("ERR", e); }
  finally { c.release(); await pool.end?.(); process.exit(0); }
})();
