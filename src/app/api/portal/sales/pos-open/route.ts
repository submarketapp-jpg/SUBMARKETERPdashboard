// POST /api/portal/sales/pos-open {pos_profile, balances: [{mode_of_payment,
// opening_amount_cents}]} — open a POS register. Fails if the profile's
// register is already open.
import { handler, readJson } from "@/lib/route";
import { posOpen } from "@/lib/workflows";

export const POST = handler(async (client, tenantId, req) => {
  const body = await readJson(req);
  const profile = String(body.pos_profile ?? "");
  const balances = (body.balances ?? []) as { mode_of_payment: string; opening_amount_cents: number }[];
  if (!profile) throw new Error("Body needs {pos_profile: <name>}");
  await client.query("begin");
  try {
    const entry = await posOpen(client, tenantId, profile, balances);
    await client.query("commit");
    return { entry };
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
});
