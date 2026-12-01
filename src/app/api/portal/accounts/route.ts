// GET /api/portal/accounts — the tenant's bank accounts + chart of accounts
// (Account rows). Real rows only; an empty chart returns empty lists.
import { handler } from "@/lib/route";

export const GET = handler(async (client, tenantId) => {
  const { rows: banks } = await client.query(
    `select name, account_name, bank, account_number, is_default, disabled
      from bank_account where tenant_id = $1 order by account_name`,
    [tenantId]
  );
  const { rows: accounts } = await client.query(
    `select name, account_name, account_type, parent_account, is_group, disabled
      from account where tenant_id = $1 order by account_name limit 200`,
    [tenantId]
  );
  return { banks, accounts, bank_count: banks.length, account_count: accounts.length };
});
