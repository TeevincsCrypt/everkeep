-- Lets demo and real money live in separately owned schemas: these functions follow the schema they were created in.
alter function assert_ledger_balanced() set search_path from current;
alter function forbid_ledger_change() set search_path from current;

-- Written once by scripts/migrate.mjs. A deploy for the other network refuses to use this database.
create table app_network (
  only_row boolean primary key default true check (only_row),
  network text not null check (network in ('devnet', 'mainnet-beta')),
  created_at timestamptz not null default now()
);
alter table app_network enable row level security;
