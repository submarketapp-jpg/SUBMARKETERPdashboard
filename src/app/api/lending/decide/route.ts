// POST /api/lending/decide {name, decision: "Approved"|"Rejected", recommended_amount?, recommended_roi?}
// Loan Application.status is allow_on_submit in Frappe Lending: an
// underwriter approves/rejects the submitted application, then "Create Loan"
// maps it to a Loan (route_new_doc via /api/doc/Loan/map-from).
import { handler, readJson } from "@/lib/route";
import { audit } from "@/lib/doc";
export const POST = handler(async (c, t, req, _p, user) => {
  if (!["owner", "admin", "manager"].includes(user.role)) throw new Error("Only an owner, admin or manager can decide loan applications (permission)");
  const b = await readJson(req);
  const decision = String(b.decision ?? "");
  if (!["Approved", "Rejected", "Open"].includes(decision)) throw new Error("decision must be Approved, Rejected or Open");
  const { rows } = await c.query(`select docstatus, status from loan_application where tenant_id=$1 and name=$2`, [t, b.name]);
  if (!rows[0]) throw new Error(`Loan Application ${b.name} not found`);
  if (Number(rows[0].docstatus) !== 1) throw new Error("Submit the application before approving or rejecting it");
  await c.query(`update loan_application set status=$3, recommended_amount=coalesce($4, recommended_amount), recommended_roi=coalesce($5, recommended_roi), modified=now(), modified_by=$6 where tenant_id=$1 and name=$2`,
    [t, b.name, decision, b.recommended_amount ?? null, b.recommended_roi ?? null, user.email]);
  await audit(c, t, "Loan Application", String(b.name), "update", { status: { from: rows[0].status, to: decision } });
  return { name: b.name, status: decision };
});
