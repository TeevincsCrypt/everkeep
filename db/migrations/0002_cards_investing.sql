alter table cards add column livemode boolean not null default false;
alter table cards add column frozen boolean not null default false;
alter table cards add column activation_pending boolean not null default false;

-- A card purchase or top-up the person pays for from their own Solana wallet.
create table card_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  client_key uuid not null,
  purpose text not null check (purpose in ('card','topup')),
  card_id uuid references cards(id),
  livemode boolean not null,
  amount bigint not null check (amount > 0),
  pay_amount bigint check (pay_amount > 0),
  partner_fee bigint,
  pay_address text,
  provider_payment_id text unique,
  status text not null default 'creating' check (status in
    ('creating','awaiting_payment','sending','paid','completed','failed','expired','needs_review')),
  message text,
  signed_tx text,
  signature text unique,
  settled_at timestamptz,
  error text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_key)
);
create index on card_payments (user_id, created_at desc);
create index on card_payments (status) where status in ('sending','paid');
alter table card_payments enable row level security;

alter table investments add column client_key uuid;
alter table investments add column message text;
alter table investments add column fingerprint text;
alter table investments add column signed_tx text;
alter table investments add column eligibility_confirmed_at timestamptz;
create unique index on investments (user_id, client_key);
