pg-service: embedded PostgreSQL for the Submarket Operations Workspace.

What this is: a real PostgreSQL server (binaries from the npm package
embedded-postgres) running on 127.0.0.1:5432, user submarket, password
submarket, database submarket. The Next.js app connects with
postgres://submarket:submarket@127.0.0.1:5432/submarket

How to run:
  cd /home/z/my-project/mini-services/pg
  bun run dev        (or: bun run start.ts)

Files:
  data/          the database cluster (initdb'd by setup)
  pg.log         postgres server log
  service.log    keepalive service log
  start.ts       durable keepalive: starts postgres if it is down, then watches
  setup markers  .state/*.done record which SQL files have been applied

Schema: applied in this order (see sql/ in the project root):
  04_local_auth_shim.sql, unified-schema.sql, 02_rls_and_rei_seed.sql,
  03_app_tables.sql
Re-apply after a data dir reset:
  cd /home/z/my-project && bun run db:apply
