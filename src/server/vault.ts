import { computeRoundup } from "@/lib/roundup";
import { matchMerchant } from "@/lib/merchants";
import type { Tx } from "./db";
import { getBalances, lockUser, move } from "./ledger";

export type CardTxn = {
  userId: string;
  cardId: string;
  reference: string;
  originalReference?: string | null;
  kind: "purchase" | "refund" | "reversal";
  status: "pending" | "settled" | "declined" | "reversed";
  merchant: string | null;
  /** USD micros as settled on the card, or null if the provider gave no USD amount. */
  amount: bigint | null;
  currency: string;
  originalAmount?: string | null;
  occurredAt?: Date;
};

/** Record a card transaction and apply its effect on the Change Vault. Safe to replay. */
export async function recordCardTransaction(tx: Tx, t: CardTxn) {
  await lockUser(tx, t.userId);
  // A final status never goes back to pending when events arrive out of order.
  const [row] = await tx`
    insert into card_transactions (user_id, card_id, provider_reference, original_reference, kind, status,
      merchant, amount, currency, original_amount, occurred_at)
    values (${t.userId}, ${t.cardId}, ${t.reference}, ${t.originalReference ?? null}, ${t.kind}, ${t.status},
      ${t.merchant}, ${t.amount === null ? null : t.amount.toString()}, ${t.currency}, ${t.originalAmount ?? null},
      ${t.occurredAt ?? new Date()})
    on conflict (provider_reference) do update set
      status = case when excluded.status = 'pending' or card_transactions.status in ('declined','reversed')
                    then card_transactions.status else excluded.status end,
      amount = case when excluded.status = 'pending' then card_transactions.amount
                    else coalesce(excluded.amount, card_transactions.amount) end,
      merchant = coalesce(excluded.merchant, card_transactions.merchant)
    where card_transactions.user_id = excluded.user_id
    returning id, kind, status, amount, merchant, original_reference`;
  if (!row) throw new Error("Transaction reference belongs to another user");

  if (row.kind === "purchase") {
    if (row.status === "reversed") await undoRoundup(tx, t.userId, row.id);
    else if (row.status === "settled" && row.amount !== null) {
      await createRoundup(tx, t.userId, { id: row.id, amount: row.amount, merchant: row.merchant });
      // The refund may have arrived before the purchase it belongs to.
      await applyRefunds(tx, t.userId, t.reference);
    }
  } else if (row.status === "settled" && row.original_reference) {
    await applyRefunds(tx, t.userId, row.original_reference);
  }
  return row.id as string;
}

async function applyRefunds(tx: Tx, userId: string, purchaseReference: string) {
  const [p] = await tx`select id, amount from card_transactions
    where provider_reference = ${purchaseReference} and user_id = ${userId} and kind = 'purchase'`;
  if (!p || p.amount === null) return;
  const [r] = await tx`select coalesce(sum(amount), 0)::bigint as total, coalesce(bool_or(kind = 'reversal'), false) as reversed
    from card_transactions
    where original_reference = ${purchaseReference} and user_id = ${userId} and kind <> 'purchase' and status = 'settled'`;
  // A partial refund keeps its round-up; a full refund or reversal gives it back.
  if (r.reversed || r.total >= p.amount) await undoRoundup(tx, userId, p.id);
}

async function createRoundup(tx: Tx, userId: string, p: { id: string; amount: bigint; merchant: string | null }) {
  const [s] = await tx`select * from investment_preferences where user_id = ${userId}`;
  const r = computeRoundup(p.amount, {
    enabled: s?.roundups_enabled ?? true,
    roundTo: s?.round_to ?? 1_000_000n,
    minPurchase: s?.min_purchase ?? 0n,
  });
  if (!r) return;
  const [roundup] = await tx`
    insert into roundups (user_id, transaction_id, original_amount, rounded_amount, roundup_amount, suggested_company, status)
    values (${userId}, ${p.id}, ${p.amount.toString()}, ${r.rounded.toString()}, ${r.change.toString()},
      ${matchMerchant(p.merchant)?.ticker ?? null}, 'unfunded')
    on conflict (transaction_id) do nothing returning id`;
  if (roundup) await fundRoundups(tx, userId);
}

/**
 * Round-ups are paid from the investment reserve in the user's own wallet, never from the card.
 * Any the reserve can't cover stay 'unfunded' and are picked up when more is allocated.
 */
export async function fundRoundups(tx: Tx, userId: string) {
  let { investment } = await getBalances(tx, userId);
  const waiting = await tx`select id, roundup_amount from roundups
    where user_id = ${userId} and status = 'unfunded' order by created_at, id`;
  for (const r of waiting) {
    if (r.roundup_amount > investment) continue;
    await move(tx, { userId, from: "investment", to: "change", amount: r.roundup_amount, kind: "roundup", reference: `roundup:${r.id}` });
    await tx`update roundups set status = 'saved', updated_at = now() where id = ${r.id}`;
    investment -= r.roundup_amount;
  }
}

async function undoRoundup(tx: Tx, userId: string, transactionId: string) {
  const [r] = await tx`select id, status, roundup_amount from roundups where transaction_id = ${transactionId}`;
  if (!r || (r.status !== "saved" && r.status !== "unfunded")) return;
  let next = "reversed";
  if (r.status === "saved") {
    const b = await getBalances(tx, userId);
    // Already invested: the change stays in the portfolio rather than forcing a sale.
    if (b.change < r.roundup_amount) next = "kept_after_refund";
    else await move(tx, { userId, from: "change", to: "investment", amount: r.roundup_amount, kind: "roundup_reversal", reference: `roundup_reversal:${r.id}` });
  }
  await tx`update roundups set status = ${next}, updated_at = now() where id = ${r.id}`;
}
