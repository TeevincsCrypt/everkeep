import "server-only";
import { isMainnet } from "@/lib/chains";
import { hasMoneyAccess } from "./access";
import { db } from "./db";
import { getBalances } from "./ledger";
import { walletBalances } from "./solana";
import { cardsReady } from "./vibed";

export async function overview(userId: string) {
  const sql = db();
  const [wallets, ledger, transfers, sponsorships, cards, cardTransactions, roundups, investments, cardPayments, prefs, allocations, notifications, vault, sends] = await Promise.all([
    sql`select chain, wallet_type, address from wallets where user_id = ${userId}`,
    sql.begin((tx) => getBalances(tx, userId)),
    sql`select id, source_chain, status, amount, received_amount, burn_tx, mint_tx, error, created_at, completed_at from transfers where user_id = ${userId} order by created_at desc limit 50`,
    sql`select id, status, lamports, signature, created_at from gas_sponsorships where user_id = ${userId} order by created_at desc limit 5`,
    sql`select id, last_four, status, provider_balance, frozen, activation_pending, livemode, synced_at from cards where user_id = ${userId} order by created_at desc`,
    sql`select id, kind, status, merchant, amount, currency, original_amount, occurred_at from card_transactions where user_id = ${userId} order by occurred_at desc limit 50`,
    sql`select r.id, r.original_amount, r.rounded_amount, r.roundup_amount, r.status, r.suggested_company, r.created_at, t.merchant, t.provider_reference
        from roundups r join card_transactions t on t.id = r.transaction_id where r.user_id = ${userId} order by r.created_at desc limit 50`,
    sql`select id, provider, asset, asset_mint, amount, source, token_quantity, token_decimals, status, transaction_hash, error, created_at from investments where user_id = ${userId} and status <> 'expired' order by created_at desc limit 50`,
    sql`select id, purpose, amount, pay_amount, partner_fee, status, livemode, signature, error, expires_at, created_at from card_payments where user_id = ${userId} and status not in ('creating','failed') order by created_at desc limit 30`,
    sql`select roundups_enabled, round_to, min_purchase, mode, investment_threshold, selected_assets from investment_preferences where user_id = ${userId}`,
    sql`select t.id, t.kind, t.created_at, max(e.amount) as amount, max(e.account) filter (where e.account <> 'wallet') as account
        from ledger_transactions t join ledger_entries e on e.transaction_id = t.id
        where t.user_id = ${userId} and t.kind like 'allocate_%' group by t.id order by t.created_at desc limit 30`,
    sql`select id, title, body, created_at, read_at from notifications where user_id = ${userId} order by created_at desc limit 20`,
    sql`select coalesce(sum(roundup_amount) filter (where status in ('saved','kept_after_refund')), 0)::bigint as total,
        coalesce(sum(roundup_amount) filter (where status = 'unfunded'), 0)::bigint as unfunded from roundups where user_id = ${userId}`,
    sql`select id, source, destination, amount, status, signature, error, created_at from sends where user_id = ${userId} and status <> 'awaiting_approval' order by created_at desc limit 50`,
  ]);
  const solana = wallets.find((w) => w.chain === "solana");
  const wallet = solana
    ? await walletBalances(solana.address).catch((e) => {
        console.error("wallet balance", e);
        return null;
      })
    : null;
  return {
    evmAddress: wallets.find((w) => w.chain === "base")?.address ?? null,
    solanaAddress: solana?.address ?? null, solanaWalletType: solana?.wallet_type ?? null,
    wallet, ledger, transfers, sponsorships, cards, cardTransactions, roundups, investments, cardPayments, sends,
    preferences: prefs[0] ?? null, allocations, notifications, vault: vault[0],
    capabilities: { cards: cardsReady(), money: await hasMoneyAccess(userId), investing: isMainnet && !!process.env.TOKENIZED_STOCK_API_KEY },
  };
}
