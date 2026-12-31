import "server-only";
import { PublicKey } from "@solana/web3.js";
import { normalizeTransactions, usdFromNumber } from "@/lib/card-transactions";
import { formatUsd, toDecimal } from "@/lib/money";
import { requireMoneyAccess } from "./access";
import { db } from "./db";
import { maxPayment } from "./env";
import { UserError } from "./http";
import { earmarked, getBalances, lockUser, move } from "./ledger";
import { notify } from "./notify";
import { broadcast, buildUsdcPayment, checkSigned, cosign, transactionOutcome, walletBalances } from "./solana";
import { recordCardTransaction } from "./vault";
import { vibed, VibedError, vibedMode } from "./vibed";

const messages: Record<string, string> = {
  PHONE_REQUIRED: "A mobile number is needed for a new card.", BAD_PHONE: "That isn't a valid mobile number. Include the country code, like +14155550123.",
  CARDHOLDER_REJECTED: "The card issuer didn't accept that phone number. You haven't been charged.", BAD_AMOUNT: "That amount is below the minimum.",
  CARD_NOT_ACTIVE: "Your card is still switching on. Try again in a few minutes.", CARD_NOT_READY: "Your card isn't ready yet. Try again in a few minutes.",
  CARD_RETIRED: "This card can't be topped up any more. You can get a new one.",
};
/** Turns provider errors into something a person can act on. */
async function guard<T>(p: Promise<T>): Promise<T> {
  return p.catch((e) => {
    if (!(e instanceof VibedError)) throw e;
    console.error(e.message);
    throw new UserError(messages[e.code] ?? "The card service is busy right now. Try again in a minute.", messages[e.code] ? 409 : 503);
  });
}

async function ownCard(userId: string, id: string) {
  const [c] = await db()`select * from cards where id = ${id} and user_id = ${userId}`;
  if (!c?.vibed_card_id) throw new UserError("We couldn't find that card.", 404);
  return c;
}
async function ownPayment(userId: string, id: string) {
  const [p] = await db()`select * from card_payments where id = ${id} and user_id = ${userId}`;
  if (!p) throw new UserError("We couldn't find that payment.", 404);
  return p;
}
const firstMinimum = 10_000_000n;

export async function cardPricing() {
  const p = await guard(vibed.pricing());
  return { issue: usdFromNumber(p.card_issue_usd)!, feePercent: p.topup_fee_percent, fixedFee: usdFromNumber(p.topup_fixed_fee_usd)!, topupMin: usdFromNumber(p.topup_min_usd)!, firstMin: firstMinimum, mode: vibedMode() };
}

// ── Paying for a card or top-up ──────────────────────────────────────

/** Asks Vibed for an exact price and a one-time USDC address. Nothing is paid yet. */
export async function createCardPayment(userId: string, p: { purpose: "card" | "topup"; cardId?: string; amount: bigint; phone?: string; key: string }) {
  const livemode = vibedMode() === "live";
  if (p.amount % 10_000n) throw new UserError("Use whole cents.");
  if (p.amount > maxPayment()) throw new UserError(`The most you can add at once is ${formatUsd(maxPayment())}.`);
  await requireMoneyAccess(userId);
  const min = p.purpose === "card" ? firstMinimum : (await cardPricing()).topupMin;
  if (p.amount < min) throw new UserError(`The minimum is ${formatUsd(min)}.`);
  const card = p.purpose === "topup" ? await ownCard(userId, p.cardId ?? "00000000-0000-0000-0000-000000000000") : null;
  if (card && card.status !== "active") throw new UserError("This card can't be topped up right now.", 409);
  const row = await db().begin(async (tx) => {
    await lockUser(tx, userId);
    const [same] = await tx`select * from card_payments where user_id = ${userId} and client_key = ${p.key}`;
    if (same) return same;
    if (p.purpose === "card") {
      const [has] = await tx`select 1 from cards where user_id = ${userId} and status <> 'failed'
        union all select 1 from card_payments where user_id = ${userId} and purpose = 'card' and status in ('sending','paid','needs_review')`;
      if (has) throw new UserError("You already have a card, or one on its way.", 409);
    }
    const [r] = await tx`insert into card_payments (user_id, client_key, purpose, card_id, livemode, amount)
      values (${userId}, ${p.key}, ${p.purpose}, ${card?.id ?? null}, ${livemode}, ${p.amount.toString()}) returning *`;
    return r;
  });
  if (row.status !== "creating") return row.id as string;
  try {
    const v = await vibed.createPayment({ type: p.purpose, amount_usd: Number(toDecimal(p.amount)), client_ref: userId, ...(card ? { card_id: card.vibed_card_id } : { phone: p.phone }) }, `everkeep-payment-${row.id}`);
    const pay = usdFromNumber(v.pay_amount)!;
    if (pay < p.amount) throw new Error("Vibed quoted less than the load amount");
    if (livemode) {
      if (v.pay_currency !== "USDC" || v.pay_network !== "solana" || !v.pay_address) throw new Error("Unexpected Vibed payment currency or network");
      new PublicKey(v.pay_address);
    }
    await db()`update card_payments set status = 'awaiting_payment', provider_payment_id = ${v.id}, pay_amount = ${pay.toString()},
      partner_fee = ${usdFromNumber(v.fee_usd ?? 0)!.toString()}, pay_address = ${v.pay_address ?? null}, expires_at = ${v.expires_at ?? null}, updated_at = now()
      where id = ${row.id} and status = 'creating'`;
  } catch (e) {
    if (e instanceof VibedError && e.refused) await db()`update card_payments set status = 'failed', error = ${e.code}, updated_at = now() where id = ${row.id}`;
    return guard(Promise.reject(e));
  }
  return row.id as string;
}

/** The transaction for the user to sign. Spending money only: reserves and change are never touched. */
export async function buildCardPayment(userId: string, id: string) {
  const p = await ownPayment(userId, id);
  if (!p.livemode) throw new UserError("Test payments are simulated and don't use your wallet.", 409);
  if (p.status !== "awaiting_payment") throw new UserError("This payment has already moved on.", 409);
  if ((await guard(vibed.payment(p.provider_payment_id))).status !== "waiting") throw new UserError("This quote is no longer open. Start again for a new one.", 409);
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  const [chain, b] = await Promise.all([walletBalances(w.address), db().begin((tx) => getBalances(tx, userId))]);
  if (b.spending < p.pay_amount) throw new UserError(`This costs ${formatUsd(p.pay_amount)}, but you have ${formatUsd(b.spending)} set aside for spending.`, 409);
  if (chain.usdc - (earmarked(b) - b.spending) < p.pay_amount) throw new UserError("Your wallet doesn't hold enough USDC without using your investing money.", 409);
  const built = await buildUsdcPayment(w.address, p.pay_address, p.pay_amount);
  await db()`update card_payments set message = ${built.message}, updated_at = now() where id = ${id} and status = 'awaiting_payment'`;
  return { transaction: built.transaction };
}

export async function submitCardPayment(userId: string, id: string, signed: string) {
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  await db().begin(async (tx) => {
    await lockUser(tx, userId);
    const [p] = await tx`select * from card_payments where id = ${id} and user_id = ${userId} for update`;
    if (!p?.message || !p.livemode) throw new UserError("Start this payment again.", 409);
    if (p.status !== "awaiting_payment") return; // already sent
    const t = checkSigned(signed, p.message, w.address);
    if (!t) throw new UserError("That approval doesn't match this payment.", 400);
    const { signedTx, signature } = cosign(t);
    await move(tx, { userId, from: "spending", to: "card_transit", amount: p.pay_amount, kind: "card_payment", reference: `cardpay:${signature}` });
    await tx`update card_payments set status = 'sending', signed_tx = ${signedTx}, signature = ${signature}, error = null, updated_at = now() where id = ${id}`;
  });
  await settleCardPayment(id);
}

/** Sends (or re-sends) the stored transaction and books what really happened on Solana. */
export async function settleCardPayment(id: string) {
  const [p] = await db()`select * from card_payments where id = ${id} and signature is not null and settled_at is null`;
  if (!p) return syncCardPayment(id);
  let out = await transactionOutcome(p.signature, p.signed_tx);
  for (let i = 0; out === "pending" && i < 8; i++) {
    if (i % 3 === 0) await broadcast(p.signed_tx).catch((e) => console.error("card payment send", e));
    await new Promise((r) => setTimeout(r, 1500));
    out = await transactionOutcome(p.signature, p.signed_tx);
  }
  if (out === "pending") return;
  await db().begin(async (tx) => {
    await lockUser(tx, p.user_id);
    const [cur] = await tx`select 1 from card_payments where id = ${id} and signature = ${p.signature} and settled_at is null for update`;
    if (!cur) return;
    const base = { userId: p.user_id as string, amount: p.pay_amount as bigint, from: "card_transit" as const };
    if (out === "confirmed") {
      await move(tx, { ...base, to: "external", kind: "card_payment_sent", reference: `cardpay_sent:${p.signature}` });
      await tx`update card_payments set settled_at = now(), status = case when status = 'sending' then 'paid' else status end, updated_at = now() where id = ${id}`;
    } else {
      await move(tx, { ...base, to: "spending", kind: "card_payment_returned", reference: `cardpay_returned:${p.signature}` });
      await tx`update card_payments set status = 'awaiting_payment', signature = null, signed_tx = null, message = null,
        error = 'The payment didn''t go through, so no money left your wallet.', updated_at = now() where id = ${id}`;
    }
  });
  if (out === "confirmed") await syncCardPayment(id);
}

/** Brings our record in line with Vibed's, which is the authority on whether the card was made or loaded. */
export async function syncCardPayment(id: string) {
  const [p] = await db()`select * from card_payments where id = ${id} and provider_payment_id is not null and status in ('awaiting_payment','sending','paid')`;
  if (!p) return;
  const v = await vibed.payment(p.provider_payment_id);
  if (v.status === "completed" && v.card_id) {
    const cardId = await syncCard(v.card_id, p.user_id);
    await db()`update card_payments set status = 'completed', card_id = ${cardId}, error = null, updated_at = now() where id = ${id}`;
    await notify(p.user_id, "card", p.purpose === "card" ? "Your virtual card is ready" : `${formatUsd(p.amount)} added to your card`, p.purpose === "card" ? "It switches on within a few minutes." : null, `cardpay:${id}`);
  } else if (v.status === "failed" || v.status === "underpaid") {
    // The person's USDC reached the card programme's balance but not their card. A human must put this right.
    console.error(`NEEDS REVIEW: card payment ${id} is ${v.status} at Vibed`, v.error);
    await db()`update card_payments set status = 'needs_review', error = ${`Vibed: ${v.status}`}, updated_at = now() where id = ${id}`;
    await notify(p.user_id, "card", "Your card payment needs attention", "Your payment arrived, but the card step didn't complete. We're looking into it.", `cardpay_review:${id}`);
  } else if (v.status === "expired") {
    await db()`update card_payments set status = 'expired', updated_at = now() where id = ${id} and status = 'awaiting_payment'`;
  } else if (v.status !== "waiting") {
    await db()`update card_payments set status = 'paid', updated_at = now() where id = ${id} and status in ('awaiting_payment','sending')`;
  }
}

// ── The card itself ──────────────────────────────────────────────────

/** Refreshes a card and its transactions from Vibed. `owner` is only needed the first time we see a card. */
export async function syncCard(vibedCardId: string, owner?: string): Promise<string | null> {
  const [known] = await db()`select id, user_id from cards where vibed_card_id = ${vibedCardId}`;
  const c = await vibed.card(vibedCardId);
  const ref = known?.user_id ?? owner ?? c.client_ref;
  const [user] = /^[0-9a-f-]{36}$/i.test(ref ?? "") ? await db()`select id from users where id = ${ref}` : [];
  if (!user) return null;
  const balance = typeof c.balance_usd === "number" ? usdFromNumber(c.balance_usd)!.toString() : null;
  const [row] = await db()`insert into cards (user_id, vibed_card_id, last_four, status, provider_balance, frozen, activation_pending, livemode, synced_at)
    values (${user.id}, ${c.id}, ${c.last4 ?? null}, ${c.status}, ${balance}, ${c.frozen ?? c.status === "frozen"}, ${c.activation_pending ?? false}, ${vibedMode() === "live"}, now())
    on conflict (vibed_card_id) do update set last_four = coalesce(excluded.last_four, cards.last_four), status = excluded.status,
      provider_balance = coalesce(excluded.provider_balance, cards.provider_balance), frozen = excluded.frozen, activation_pending = excluded.activation_pending, synced_at = now()
    returning id`;
  if (!c.activation_pending && c.status !== "failed") {
    const { data } = await vibed.transactions(c.id);
    for (const t of normalizeTransactions(c.id, data)) await db().begin((tx) => recordCardTransaction(tx, { ...t, userId: user.id, cardId: row.id }));
  }
  return row.id;
}

export async function revealCard(userId: string, id: string) {
  const d = await guard(vibed.reveal((await ownCard(userId, id)).vibed_card_id));
  return { name: d.name ?? null, number: d.number ?? null, cvv: d.cvv ?? null, expiry: d.expiry ?? null, billingAddress: typeof d.billing_address === "string" ? d.billing_address : null, detailsUrl: d.details_url?.startsWith("https://") ? d.details_url : null };
}
export const cardCodes = async (userId: string, id: string) => guard(vibed.codes((await ownCard(userId, id)).vibed_card_id));
export async function setFrozen(userId: string, id: string, frozen: boolean, key: string) {
  const c = await ownCard(userId, id);
  await guard(vibed.freeze(c.vibed_card_id, frozen, `everkeep-freeze-${key}`));
  await guard(syncCard(c.vibed_card_id));
}
export async function walletLink(userId: string, id: string, key: string) {
  const r = await guard(vibed.walletLink((await ownCard(userId, id)).vibed_card_id, `everkeep-wallet-${key}`));
  return { link: r.wallet_link?.startsWith("https://") ? r.wallet_link : null };
}

// ── Test network only ────────────────────────────────────────────────

const onlyTest = () => { if (vibedMode() !== "test") throw new UserError("Not available.", 404); };
export async function simulateCardPayment(userId: string, id: string) {
  onlyTest();
  const p = await ownPayment(userId, id);
  if (p.livemode) throw new UserError("Not available.", 404);
  if (p.status === "awaiting_payment") await guard(vibed.sandbox.pay(p.provider_payment_id, `everkeep-simpay-${id}`));
  await syncCardPayment(id);
}
export async function simulateActivation(userId: string, id: string, key: string) {
  onlyTest();
  const c = await ownCard(userId, id);
  await guard(vibed.sandbox.activate(c.vibed_card_id, `everkeep-activate-${key}`));
  await syncCard(c.vibed_card_id);
}
export async function simulatePurchase(userId: string, id: string, p: { amount: bigint; merchant: string; outcome: "approved" | "declined" }, key: string) {
  onlyTest();
  const c = await ownCard(userId, id);
  await guard(vibed.sandbox.purchase(c.vibed_card_id, { amount_usd: Number(toDecimal(p.amount)), merchant: p.merchant, outcome: p.outcome }, `everkeep-purchase-${key}`));
  await syncCard(c.vibed_card_id);
}
