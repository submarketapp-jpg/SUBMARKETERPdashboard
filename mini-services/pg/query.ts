import { Client } from "pg";
const q = process.argv.slice(2).join(" ");
const client = new Client({ connectionString: "postgres://submarket:submarket@127.0.0.1:5432/submarket" });
await client.connect();
try {
  const r = await client.query(q);
  for (const row of r.rows) console.log(JSON.stringify(row));
} catch (e) { console.error("QUERY-ERROR", String(e).slice(0, 1000)); process.exit(1); }
finally { await client.end(); }
