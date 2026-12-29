-- Everkeep core schema. All money is bigint minor units:
--   USDC / USD = micros (6 decimals), SOL = lamports (9 decimals).
-- RLS is enabled with no policies: only the server's own database role can read or write.

create table users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  chain text not null check (chain in ('base','solana')),
  wallet_type text not null check (wallet_type in ('external','everkeep')),
  address text not null,
  verified_at timestamptz not null default now(),
  unique (chain, address),
  unique (user_id, chain)
);

create table auth_nonces (
  nonce text primary key,
  purpose text not null,
  subject text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  source_chain text not null default 'base',
  destination_chain text not null default 'solana',
  source_address text not null,
  destination_address text not null,
  destination_token_account text not null,
  amount bigint not null check (amount > 0),
  max_fee bigint not null check (max_fee >= 0),
  received_amount bigint check (received_amount >= 0),
  burn_tx text unique,
  mint_tx text unique,
  cctp_nonce text unique,
  lease_until timestamptz,
  min_finality int not null default 2000,
  attestation_message text,
  attestation text,
  status text not null default 'awaiting_signature' check (status in
    ('awaiting_signature','burn_submitted','awaiting_attestation','minting','completed','failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on transfers (user_id, created_at desc);
create index on transfers (status) where status not in ('completed','failed');

create table gas_sponsorships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  transfer_id uuid not null unique references transfers(id),
  recipient text not null,
  lamports bigint not null check (lamports > 0),
  signature text unique,
  signed_tx text,
  last_valid_block_height bigint,
  status text not null default 'pending' check (status in ('pending','submitted','confirmed','failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- one live sponsorship per person and per wallet, ever
create unique index on gas_sponsorships (user_id) where status <> 'failed';
create unique index on gas_sponsorships (recipient) where status <> 'failed';

-- ── Double-entry ledger ──────────────────────────────────────────────
-- Earmarks over the USDC in the user's own Solana wallet, plus money that left it.
-- 'wallet' and 'external' are contra accounts and may go negative; all others may not.
create table ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  kind text not null,
  reference text not null unique,
  memo text,
  created_at timestamptz not null default now()
);
create index on ledger_transactions (user_id, created_at desc);

create table ledger_entries (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references ledger_transactions(id),
  user_id uuid not null references users(id),
  account text not null check (account in
    ('wallet','external','spending','investment','change','card_transit','invest_transit')),
  amount bigint not null check (amount <> 0)
);
create index on ledger_entries (transaction_id);
create index on ledger_entries (user_id, account);

create table balances (
  user_id uuid not null references users(id),
  account text not null,
  amount bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, account),
  constraint balances_non_negative check (account in ('wallet','external') or amount >= 0)
);

create function assert_ledger_balanced() returns trigger language plpgsql set search_path = public as $$
begin
  if (select sum(amount) from ledger_entries where transaction_id = new.transaction_id) <> 0 then
    raise exception 'ledger transaction % does not balance', new.transaction_id;
  end if;
  return null;
end $$;
create constraint trigger ledger_balanced after insert on ledger_entries
  deferrable initially deferred for each row execute function assert_ledger_balanced();

create function forbid_ledger_change() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'ledger is append-only'; end $$;
create trigger ledger_entries_immutable before update or delete on ledger_entries
  for each row execute function forbid_ledger_change();
create trigger ledger_transactions_immutable before update or delete on ledger_transactions
  for each row execute function forbid_ledger_change();

-- ── Virtual cards ────────────────────────────────────────────────────
create table cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  provider text not null default 'vibed',
  vibed_card_id text unique,
  last_four text,
  status text not null,
  provider_balance bigint,
  synced_at timestamptz,
  created_at timestamptz not null default now()
);
create index on cards (user_id);

create table card_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  card_id uuid not null references cards(id),
  provider_reference text not null unique,
  original_reference text,
  kind text not null check (kind in ('purchase','refund','reversal')),
  status text not null check (status in ('pending','settled','declined','reversed')),
  merchant text,
  amount bigint check (amount >= 0),
  currency text not null,
  original_amount text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on card_transactions (user_id, occurred_at desc);
create index on card_transactions (original_reference);

create table webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text not null,
  payload jsonb not null,
  status text not null default 'received' check (status in ('received','processed','ignored','failed')),
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);

-- ── Change Vault and investing ───────────────────────────────────────
create table investment_preferences (
  user_id uuid primary key references users(id),
  roundups_enabled boolean not null default true,
  round_to bigint not null default 1000000 check (round_to in (1000000, 5000000)),
  min_purchase bigint not null default 0 check (min_purchase >= 0),
  mode text not null default 'invest' check (mode in ('invest','save')),
  investment_threshold bigint not null default 25000000 check (investment_threshold >= 1000000),
  selected_assets text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table roundups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  transaction_id uuid not null unique references card_transactions(id),
  original_amount bigint not null,
  rounded_amount bigint not null,
  roundup_amount bigint not null check (roundup_amount > 0),
  suggested_company text,
  status text not null check (status in ('saved','unfunded','reversed','kept_after_refund')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (rounded_amount - original_amount = roundup_amount)
);
create index on roundups (user_id, created_at desc);

create table investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  provider text not null,
  asset text not null,
  asset_mint text not null,
  amount bigint not null check (amount > 0),
  token_quantity numeric,
  token_decimals int,
  quote jsonb,
  transaction_hash text unique,
  status text not null check (status in ('awaiting_approval','submitted','completed','failed','expired')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on investments (user_id, created_at desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  kind text not null,
  title text not null,
  body text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array['users','wallets','auth_nonces','rate_limits','transfers','gas_sponsorships',
    'ledger_transactions','ledger_entries','balances','cards','card_transactions','webhook_events',
    'investment_preferences','roundups','investments','notifications']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;
