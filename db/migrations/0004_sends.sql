-- USDC a person sends from their own Solana wallet to any other address.
alter table ledger_entries drop constraint ledger_entries_account_check;
alter table ledger_entries add constraint ledger_entries_account_check check (account in
  ('wallet','external','spending','investment','change','card_transit','invest_transit','send_transit'));

create table sends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  client_key uuid not null,
  source text not null check (source in ('wallet','spending','investment','change')),
  destination text not null,
  amount bigint not null check (amount > 0),
  status text not null default 'awaiting_approval' check (status in ('awaiting_approval','sending','completed','failed')),
  message text,
  signed_tx text,
  signature text unique,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_key)
);
create index on sends (user_id, created_at desc);
create index on sends (status) where status = 'sending';
alter table sends enable row level security;
