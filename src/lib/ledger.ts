// lib/ledger.ts — the adapter from money documents to the live ledger.
// The ledger (Unleashe migrations 20261123080000-20261123120000) owns
// financial truth: acct_post_entry is the SOLE journal writer, integer cents,
// idempotency key '<doctype>:<name>:v1'. This adapter is the only path from
// the Operations Workspace into that journal.
// LEDGER_DATABASE_URL unset -> every money submit FAILS with a named error
// and the document stays draft. A submit that cannot post must never flip
// docstatus to 1; a failed post is not a posted document.
// The adapter resolves the tenant's entity + GL book dynamically from the
// ledger database; it never hard-codes account ids. Role accounts come from
// acct_system_role_accounts.
import { Pool, PoolClient } from "pg";

export function ledgerConfigured(): boolean {
  return Boolean(process.env.LEDGER_DATABASE_URL);
}

let ledgerPool: Pool | null = null;
function getLedgerPool(): Pool {
  if (!process.env.LEDGER_DATABASE_URL) {
    throw new Error(
      "Ledger bridge not configured: LEDGER_DATABASE_URL is unset. " +
        "Money documents cannot submit until the bridge points at the ledger database."
    );
  }
  if (!ledgerPool) {
    ledgerPool = new Pool({
      connectionString: process.env.LEDGER_DATABASE_URL,
      max: 3,
    });
  }
  return ledgerPool;
}

export type LedgerLine = {
  account_id: string;
  debit?: number; // cents
  credit?: number; // cents
  customer_id?: string | null;
  vendor_id?: string | null;
  employee_id?: string | null;
  description?: string;
  against_voucher_type?: string;
  against_voucher?: string;
  due_date?: string;
};

export async function resolveLedgerContext(
  tenantId: string
): Promise<{ entityId: string; bookId: string; roles: Record<string, string> }> {
  const pool = getLedgerPool();
  const { rows: entities } = await pool.query(
    "select id from acct_entities where tenant_id = $1 order by created_at asc limit 1",
    [tenantId]
  );
  if (entities.length === 0) {
    throw new Error(
      `Ledger bridge: no acct_entities row for tenant ${tenantId}. Create the entity in the ledger first.`
    );
  }
  const entityId = entities[0].id as string;
  const { rows: books } = await pool.query(
    "select id from acct_books where entity_id = $1 order by created_at asc limit 1",
    [entityId]
  );
  if (books.length === 0) {
    throw new Error(
      `Ledger bridge: no acct_books row for entity ${entityId}. Create the GL book in the ledger first.`
    );
  }
  const { rows: roles } = await pool.query(
    "select role, account_id from acct_system_role_accounts where tenant_id = $1",
    [tenantId]
  );
  const map: Record<string, string> = {};
  for (const r of roles) map[r.role as string] = r.account_id as string;
  return { entityId, bookId: books[0].id as string, roles: map };
}

export async function postEntry(
  tenantId: string,
  opts: {
    doctype: string;
    name: string;
    entryDate: string;
    source: string;
    lines: LedgerLine[];
    memo?: string;
  }
): Promise<string> {
  const { entityId, bookId, roles } = await resolveLedgerContext(tenantId);
  void roles;
  const pool = getLedgerPool();
  // The ledger's own callers build lines as {account_id, debit, credit,
  // customer_id, description, against_voucher_type, against_voucher, due_date}
  // with integer cents — see acct_post_invoice in migration 20261123090000.
  const lines = opts.lines.map((l) => ({
    account_id: l.account_id,
    debit: l.debit ?? 0,
    credit: l.credit ?? 0,
    ...(l.customer_id ? { customer_id: l.customer_id } : {}),
    ...(l.vendor_id ? { vendor_id: l.vendor_id } : {}),
    ...(l.employee_id ? { employee_id: l.employee_id } : {}),
    ...(l.description ? { description: l.description } : {}),
    ...(l.against_voucher_type ? { against_voucher_type: l.against_voucher_type } : {}),
    ...(l.against_voucher ? { against_voucher: l.against_voucher } : {}),
    ...(l.due_date ? { due_date: l.due_date } : {}),
  }));
  const { rows } = await pool.query(
    `select acct_post_entry($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10) as id`,
    [
      tenantId,
      entityId,
      opts.entryDate,
      JSON.stringify(lines),
      opts.source,
      opts.name,
      opts.name,
      opts.memo ?? `${opts.doctype} ${opts.name}`,
      `${opts.doctype}:${opts.name}:v1`,
      bookId,
    ]
  );
  return rows[0].id as string;
}

// Find a ledger account by NAME (case-insensitive) inside the tenant's
// entity. Frappe-side account names (e.g. an expense line's default_account)
// are text names, not ledger UUIDs — this is the bridge between them.
// Returns null when nothing matches: the caller fails the submit naming
// the account instead of posting to a wrong one.
export async function findLedgerAccount(
  tenantId: string,
  entityId: string,
  name: string
): Promise<string | null> {
  const pool = getLedgerPool();
  const { rows } = await pool.query(
    `select id from acct_chart_of_accounts
      where tenant_id = $1 and entity_id = $2 and lower(name) = lower($3)
        and is_active = true
      order by created_at asc limit 1`,
    [tenantId, entityId, name]
  );
  return (rows[0]?.id as string) ?? null;
}

// Role-account helper: resolve a role through the ledger's own function
// acct_role_account(tenant_id, entity_id, role). A missing role account is
// a setup error, not a reason to post to a guessed account.
export async function roleAccount(
  tenantId: string,
  entityId: string,
  role: string
): Promise<string> {
  const pool = getLedgerPool();
  const { rows } = await pool.query(
    `select acct_role_account($1, $2, $3) as id`,
    [tenantId, entityId, role]
  );
  const id = rows[0]?.id as string | null;
  if (!id) {
    throw new Error(
      `Ledger bridge: no account mapped for role ${role} (acct_role_account returned null). Map it before posting.`
    );
  }
  return id;
}

export async function reverseEntry(
  journalEntryId: string,
  reason: string
): Promise<string> {
  const pool = getLedgerPool();
  const { rows } = await pool.query(
    `select acct_reverse_entry($1, $2) as id`,
    [journalEntryId, reason]
  );
  return rows[0].id as string;
}

export type { PoolClient };
