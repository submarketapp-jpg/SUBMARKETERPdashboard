// POST /api/portal/sales/receive-payment {invoice, amount_cents, paid_from,
// paid_to, mode_of_payment?, posting_date?} — creates + submits a Payment
// Entry (Receive) through the ledger bridge, then applies it to the invoice.
import { handler, readJson } from "@/lib/route";
import { receivePayment } from "@/lib/lifecycle";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const invoice = String(body.invoice ?? "");
  const amount = Number(body.amount_cents ?? 0);
  const paidFrom = String(body.paid_from ?? "");
  const paidTo = String(body.paid_to ?? "");
  if (!invoice) throw new Error("Body needs {invoice: <name>}");
  if (!amount || amount <= 0) throw new Error("Body needs amount_cents > 0 (integer cents)");
  if (!paidFrom || !paidTo) throw new Error("Body needs paid_from and paid_to account names");
  await client.query("begin");
  try {
    const result = await receivePayment(client, tenantId, invoice, {
      amount_cents: amount,
      paid_from: paidFrom,
      paid_to: paidTo,
      mode_of_payment: body.mode_of_payment ? String(body.mode_of_payment) : undefined,
      posting_date: body.posting_date ? String(body.posting_date) : undefined,
    });
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
