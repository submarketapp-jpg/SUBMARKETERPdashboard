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
const files = (process.env.SUPABASE ? [] : ["04_local_auth_shim.sql"]).concat(["unified-schema.sql", "02_rls_and_rei_seed.sql", "03_app_tables.sql", "05_postgis_auth_app.sql", "06_files_layouts.sql", "07_rei_fields.sql", "08_portal.sql", "09_tenant_keys.sql", "10_marketplace.sql"]);

const local = /localhost|127\.0\.0\.1/.test(url);
const client = new pg.Client({
  connectionString: url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, ""),
  ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
});
await client.connect();
try {
  for (const f of files) {
    const marker = join(stateDir, `${f}.done`);
    if (existsSync(marker)) { console.log(`${f}: already applied`); continue; }
    process.stdout.write(`${f}: applying ... `);
    try {
      // Large files are split into batches so a hosted Postgres (Supabase)
      // never exceeds max_locks_per_transaction. Batch progress is recorded so
      // a re-run resumes where it stopped.
      const batches = splitBatches(readFileSync(join(sqlDir, f), "utf8"), 150);
      const progress = join(stateDir, `${f}.batch`);
      const start = existsSync(progress) ? Number(readFileSync(progress, "utf8")) || 0 : 0;
      for (let i = start; i < batches.length; i++) {
        await client.query("begin");
        await client.query(batches[i]);
        await client.query("commit");
        writeFileSync(progress, String(i + 1));
      }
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

// Split SQL into batches of N statements with a quote-aware scanner
// ('...' with '' escapes, E'...' with backslashes, "...", $tag$...$tag$,
// -- and /* */ comments), so semicolons inside data never split a statement.
function splitBatches(sql, n) {
  const stmts = [];
  let start = 0, i = 0;
  const L = sql.length;
  while (i < L) {
    const c = sql[i];
    if (c === "-" && sql[i + 1] === "-") { const e = sql.indexOf("\n", i); i = e < 0 ? L : e + 1; continue; }
    if (c === "/" && sql[i + 1] === "*") { const e = sql.indexOf("*/", i + 2); i = e < 0 ? L : e + 2; continue; }
    if (c === "'") {
      const esc = i > 0 && (sql[i - 1] === "E" || sql[i - 1] === "e") && !/[A-Za-z0-9_]/.test(sql[i - 2] || " ");
      i++;
      while (i < L) {
        if (esc && sql[i] === "\\") { i += 2; continue; }
        if (sql[i] === "'") { if (sql[i + 1] === "'") { i += 2; continue; } i++; break; }
        i++;
      }
      continue;
    }
    if (c === '"') { const e = sql.indexOf('"', i + 1); i = e < 0 ? L : e + 1; continue; }
    if (c === "$") {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 64));
      if (m && !/[A-Za-z0-9_]/.test(sql[i - 1] || " ")) { const e = sql.indexOf(m[0], i + m[0].length); i = e < 0 ? L : e + m[0].length; continue; }
    }
    if (c === ";") { stmts.push(sql.slice(start, i + 1)); start = i + 1; }
    i++;
  }
  if (sql.slice(start).trim()) stmts.push(sql.slice(start));
  const out = [];
  for (let k = 0; k < stmts.length; k += n) out.push(stmts.slice(k, k + n).join(""));
  return out;
}
