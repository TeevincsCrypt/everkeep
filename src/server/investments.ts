import "server-only";
import { VersionedTransaction } from "@solana/web3.js";
import { SOLANA } from "@/lib/chains";
import { formatUsd, USD } from "@/lib/money";
import { requireMoneyAccess } from "./access";
import { db } from "./db";
import { UserError } from "./http";
import { available, getBalances, lockUser, move } from "./ledger";
import { notify } from "./notify";
import { checkSigned, signatureOf, tokenDelta, transactionOutcome, walletBalances } from "./solana";
import { stockProvider } from "./stocks";
import { fundRoundups } from "./vault";

/** Spare change, or money the person set aside for investing. Never spending money. */
export type InvestSource = "change" | "investment";
const places: Record<InvestSource, string> = { change: "in your Change Vault", investment: "set aside for investing" };

/** Prices a purchase and prepares it for signing. Buys nothing and reserves nothing. */
export async function prepareInvestment(userId: string, p: { ticker: string; amount: bigint; source: InvestSource; key: string }) {
  const provider = stockProvider();
  if (p.amount < USD) throw new UserError("The smallest investment is $1.");
  if (p.amount % 10_000n) throw new UserError("Use whole cents.");
  await requireMoneyAccess(userId);
  const asset = (await provider.assets()).find((a) => a.ticker === p.ticker);
  if (!asset) throw new UserError("That company isn't available right now.", 409);
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  const [chain, b] = await Promise.all([walletBalances(w.address), db().begin((tx) => getBalances(tx, userId))]);
  if (b[p.source] < p.amount) throw new UserError(`You have ${formatUsd(b[p.source])} ${places[p.source]}.`, 409);
  if (available(b, chain.usdc, p.source) < p.amount) throw new UserError("Your wallet doesn't hold enough USDC for this.", 409);
  const t = await provider.buildBuy(w.address, asset.mint, p.amount);
  const tx = VersionedTransaction.deserialize(Buffer.from(t.transaction, "base64"));
  if (tx.message.staticAccountKeys[0].toBase58() !== w.address) throw new Error("Trade is not payable by the user's wallet");
  const message = Buffer.from(tx.message.serialize()).toString("base64");
  const quote = { out: t.out.toString(), minOut: t.minOut?.toString() ?? null, fee: t.fee?.toString() ?? null };
  const [row] = await db()`insert into investments (user_id, client_key, provider, asset, asset_mint, amount, source, quote, message, fingerprint, status)
    values (${userId}, ${p.key}, ${provider.id}, ${asset.ticker}, ${asset.mint}, ${p.amount.toString()}, ${p.source}, ${db().json(quote)}, ${message}, ${t.fingerprint}, 'awaiting_approval')
    on conflict (user_id, client_key) do update set quote = excluded.quote, message = excluded.message, fingerprint = excluded.fingerprint, updated_at = now()
      where investments.status = 'awaiting_approval' and investments.asset_mint = excluded.asset_mint and investments.amount = excluded.amount and investments.source = excluded.source
    returning id`;
  if (!row) throw new UserError("Start this investment again.", 409);
  return { id: row.id as string, transaction: t.transaction, asset, fee: t.fee, estimatedShares: t.out };
}

export async function submitInvestment(userId: string, id: string, signed: string) {
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  const row = await db().begin(async (tx) => {
    await lockUser(tx, userId);
    const [i] = await tx`select * from investments where id = ${id} and user_id = ${userId} for update`;
    if (!i) throw new UserError("We couldn't find that investment.", 404);
    if (i.status !== "awaiting_approval") return null; // already sent
    const t = checkSigned(signed, i.message, w.address);
    if (!t) throw new UserError("That approval doesn't match this investment.", 400);
    const signature = signatureOf(t);
    await move(tx, { userId, from: i.source, to: "invest_transit", amount: i.amount, kind: "invest", reference: `invest:${signature}` });
    await tx`update investments set status = 'submitted', transaction_hash = ${signature}, signed_tx = ${signed}, eligibility_confirmed_at = now(), updated_at = now() where id = ${id}`;
    return i;
  });
  // The chain, not this response, decides whether it worked.
  if (row) await stockProvider().submit({ wallet: w.address, mint: row.asset_mint, signedTransaction: signed, fingerprint: row.fingerprint }).catch((e) => console.error("investment submit", e));
  await settleInvestment(id);
}

export async function settleInvestment(id: string) {
  const [i] = await db()`select i.*, w.address from investments i join wallets w on w.user_id = i.user_id and w.chain = 'solana' where i.id = ${id} and i.status = 'submitted'`;
  if (!i) return;
  const out = await transactionOutcome(i.transaction_hash, i.signed_tx);
  if (out === "pending") return;
  const [bought, paid] = out === "confirmed" ? await Promise.all([tokenDelta(i.transaction_hash, i.address, i.asset_mint), tokenDelta(i.transaction_hash, i.address, SOLANA.usdcMint)]) : [null, null];
  if (out === "confirmed" && (!bought || !paid)) return; // not indexed yet
  await db().begin(async (tx) => {
    await lockUser(tx, i.user_id);
    const done = await tx`update investments set status = ${out === "confirmed" ? "completed" : "failed"}, token_quantity = ${bought?.delta.toString() ?? null}, token_decimals = ${bought?.decimals ?? null},
      error = ${out === "confirmed" ? null : `The purchase didn't go through. Your money is back ${places[i.source as InvestSource]}.`}, updated_at = now() where id = ${id} and status = 'submitted' returning id`;
    if (!done.length) return;
    const spent = paid ? (-paid.delta < i.amount ? -paid.delta : (i.amount as bigint)) : 0n;
    const base = { userId: i.user_id as string, from: "invest_transit" as const };
    if (spent > 0n) await move(tx, { ...base, to: "external", amount: spent, kind: "invest_settled", reference: `invest_settled:${i.transaction_hash}` });
    if (spent < i.amount) {
      await move(tx, { ...base, to: i.source, amount: i.amount - spent, kind: "invest_returned", reference: `invest_returned:${i.transaction_hash}` });
      if (i.source === "investment") await fundRoundups(tx, i.user_id);
    }
    if (spent > 0n) await tx`update investments set amount = ${spent.toString()} where id = ${id}`;
  });
  await notify(i.user_id, "invest", out === "confirmed" ? `You invested in ${i.asset}` : `Your ${i.asset} purchase didn't go through`, out === "confirmed" ? "The tokens are in your Solana wallet." : `Your money is back ${places[i.source as InvestSource]}.`, `invest:${id}`);
}
