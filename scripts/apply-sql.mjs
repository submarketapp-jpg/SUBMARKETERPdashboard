// scripts/apply-sql.mjs - apply the Submarket SQL files via node-postgres.
// Local apply order (auth shim FIRST - RLS policies call auth.jwt()).
// Reads DATABASE_URL from the environment or .env.local; each file runs in a
// single transaction and is marked done in mini-services/pg/.state so
// re-running is idempotent.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
let url = process.env.DATABASE_URL;
if (!url && existsSync(join(here, "..", ".env.local"))) {
  for (const line of readFileSync(join(here, "..", ".env.local"), "utf8").split("\n")) {
    const m = /^\s*DATABASE_URL\s*=\s*(.+?)\s*$/.exec(line);
    if (m) url = m[1].trim();
  }
}
if (!url) { console.error("DATABASE_URL not set"); process.exit(1); }

const sqlDir = join(here, "..", "sql");
const stateDir = join(here, "..", "mini-services", "pg", ".state");
mkdirSync(stateDir, { recursive: true });
const files = ["04_local_auth_shim.sql", "unified-schema.sql", "02_rls_and_rei_seed.sql", "03_app_tables.sql"];

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  for (const f of files) {
    const marker = join(stateDir, `${f}.done`);
    if (existsSync(marker)) { console.log(`${f}: already applied`); continue; }
    process.stdout.write(`${f}: applying ... `);
    try {
      await client.query("begin");
      await client.query(readFileSync(join(sqlDir, f), "utf8"));
      await client.query("commit");
      writeFileSync(marker, new Date().toISOString());
      console.log("OK");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      console.error(`FAILED: ${String(e).slice(0, 800)}`);
      process.exit(1);
    }
  }
} finally {
  await client.end();
}
console.log("db:apply complete");
