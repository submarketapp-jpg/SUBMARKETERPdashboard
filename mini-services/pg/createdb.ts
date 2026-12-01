import { Client } from "pg";
const c = new Client({ connectionString: "postgres://submarket:submarket@127.0.0.1:5432/postgres" });
await c.connect();
const r = await c.query("select 1 from pg_database where datname='submarket'");
if (r.rowCount === 0) await c.query("create database submarket owner submarket");
console.log("database submarket ready");
await c.end();
