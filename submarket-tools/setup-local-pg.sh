#!/bin/bash
# setup-local-pg.sh — install PostgreSQL 17 (PGDG), start the default
# cluster, create the submarket user/db, and apply the schema in the
# correct local order (shim first).
# NOTE: the cluster lives in /var/lib (ephemeral across VM replacement).
# A custom data dir under ~/workspace cannot work: the home mount does not
# permit chown to the postgres user, and initdb refuses to run as root.
# The durable source is the SQL in sql/ — re-running this script after a
# replacement restores the database in seconds (plus the apt install).
# Run after `apt-get update` has completed. Re-runs re-apply the SQL.
set -e
export DEBIAN_FRONTEND=noninteractive
if [ ! -x /usr/lib/postgresql/17/bin/initdb ]; then
  apt-get install -y postgresql-17
fi
if ! pg_lsclusters | grep -q "17.*main.*online"; then
  pg_ctlcluster 17 main start || su postgres -c '/usr/lib/postgresql/17/bin/pg_ctl -D /var/lib/postgresql/17/main -l /tmp/pg.log start'
fi
sleep 2
su postgres -c "psql -c \"CREATE USER submarket WITH PASSWORD 'submarket';\" -c 'CREATE DATABASE submarket OWNER submarket;'" 2>&1 | grep -v "already exists" || true
cd ~/workspace/submarket-ops/sql
for f in 04_local_auth_shim.sql unified-schema.sql 02_rls_and_rei_seed.sql 03_app_tables.sql; do
  PGPASSWORD=submarket psql -h 127.0.0.1 -U submarket -d submarket -v ON_ERROR_STOP=1 -q -f "$f" && echo "$f OK"
done
PGPASSWORD=submarket psql -h 127.0.0.1 -U submarket -d submarket -t -c "select 'tables: ' || count(*) from information_schema.tables where table_schema='public';" -c "select 'doctypes: ' || count(*) from app_doctype;" -c "select 'fields: ' || count(*) from app_docfield;"
