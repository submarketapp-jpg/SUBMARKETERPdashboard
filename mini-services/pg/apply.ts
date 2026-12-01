import { Client } from "pg";
import { readFileSync } from "fs";
const file = process.argv[2];
if (!file) { console.error("usage: bun run apply.ts <file.sql>"); process.exit(2); }
const sql = readFileSync(file, "utf8");
const client = new Client({ connectionString: "postgres://submarket:submarket@127.0.0.1:5432/submarket" });
await client.connect();
try {
  await client.query("begin");
  await client.query(sql);
  await client.query("commit");
  console.log("APPLIED", file);
} catch (e) {
  await client.query("rollback").catch(() => {});
  console.error("FAILED", file, String(e).slice(0, 2000));
  process.exit(1);
} finally { await client.end(); }
