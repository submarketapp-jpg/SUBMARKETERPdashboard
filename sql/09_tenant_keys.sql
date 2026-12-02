-- 09_tenant_keys.sql — document names are unique per workspace, not
-- globally. Frappe names (Customer "Acme", Account "Cash - SM") are chosen
-- by people, so two workspaces must be able to use the same one. Every
-- tenant table whose primary key is (name) becomes (tenant_id, name).
-- Idempotent: tables already keyed on (tenant_id, name) are skipped.
do $$
declare r record;
begin
  for r in
    select c.oid::regclass as tbl, con.conname
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     where con.contype = 'p'
       and array_length(con.conkey, 1) = 1
       and (select attname from pg_attribute where attrelid = c.oid and attnum = con.conkey[1]) = 'name'
       and exists (select 1 from pg_attribute where attrelid = c.oid and attname = 'tenant_id' and not attisdropped)
       and not exists (select 1 from pg_constraint f where f.contype = 'f' and f.confrelid = c.oid)
  loop
    execute format('update %s set tenant_id = %L where tenant_id is null', r.tbl, '94dcac61-ceea-487a-996b-b66941135e83');
    execute format('alter table %s alter column tenant_id set not null', r.tbl);
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add primary key (tenant_id, name)', r.tbl);
  end loop;
end $$;
