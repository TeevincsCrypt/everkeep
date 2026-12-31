import "server-only";
import { PublicKey } from "@solana/web3.js";
import { formatUsd, toDecimal } from "@/lib/money";
import { db } from "./db";
import { UserError } from "./http";
import { type Account, earmarked, getBalances, lockUser, move } from "./ledger";
import { notify } from "./notify";
import { broadcast, buildUsdcPayment, checkSigned, cosign, recipient, relayerLamports, transactionOutcome, walletBalances } from "./solana";

export type Source = Extract<Account, "wallet" | "spending" | "investment" | "change">;
const labels: Record<Source, string> = { wallet: "not allocated", spending: "in spending", investment: "in investing", change: "in your Change Vault" };

/** Enough for Everkeep to pay the network fee on one send. */
const SEND_FEE = 100_000n;

/** What can leave from one place without touching money set aside for anything else. */
function sendable(b: Record<Account, bigint>, usdc: bigint, source: Source) {
  const own = source === "wallet" ? 0n : b[source];
  const free = usdc - (earmarked(b) - own);
  return source === "wallet" || free < own ? free : own;
}
function requireFunds(b: Record<Account, bigint>, usdc: bigint, source: Source, amount: bigint) {
  const max = sendable(b, usdc, source);
  if (amount > max) throw new UserError(`You have ${formatUsd(max > 0n ? max : 0n)} ${labels[source]} that can be sent.`, 409);
}
async function ownWallet(userId: string) {
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  if (!w) throw new UserError("Set up your Solana wallet first.");
  return w.address as string;
}

/** Checks an address someone typed, before any money is involved. */
async function checkRecipient(owner: string, to: string) {
  if (/^0x/i.test(to)) throw new UserError("That's an Ethereum-style address. Everkeep sends on Solana, so ask for a Solana address.");
  let key: PublicKey;
  try { key = new PublicKey(to); } catch { throw new UserError("That isn't a Solana address. Check it and try again."); }
  if (key.toBase58() !== to) throw new UserError("That isn't a Solana address. Check it and try again.");
  if (to === owner) throw new UserError("That's your own wallet address.");
  const r = await recipient(to);
  if (!r.isWallet) throw new UserError("That address belongs to a token or an app, not a wallet, so money sent there could be lost.");
  if (!r.canReceive) throw new UserError("That address can't receive USDC: its USDC account is frozen or belongs to someone else. Ask for a different address.");
  return r;
}
async function terms(owner: string, to: string) {
  const [r, mine] = await Promise.all([checkRecipient(owner, to), walletBalances(owner)]);
  if (r.openingCost > 0n && mine.lamports < r.openingCost + r.walletMinimum)
    throw new UserError(`That address has never held USDC, so sending there costs a one-time ${toDecimal(r.openingCost, 9)} SOL. Your wallet has ${toDecimal(mine.lamports, 9)} SOL and needs at least ${toDecimal(r.openingCost + r.walletMinimum, 9)}.`, 409);
  return { ...r, usdc: mine.usdc };
}

/** Records what the person wants to send and returns what they need to know first. Nothing moves. */
export async function createSend(userId: string, p: { to: string; amount: bigint; source: Source; key: string }) {
  if (p.amount < 10_000n) throw new UserError("The least you can send is $0.01.");
  const t = await terms(await ownWallet(userId), p.to);
  const id = await db().begin(async (tx) => {
    await lockUser(tx, userId);
    requireFunds(await getBalances(tx, userId), t.usdc, p.source, p.amount);
    await tx`insert into sends (user_id, client_key, source, destination, amount)
      values (${userId}, ${p.key}, ${p.source}, ${p.to}, ${p.amount.toString()}) on conflict (user_id, client_key) do nothing`;
    const [r] = await tx`select id, source, destination, amount from sends where user_id = ${userId} and client_key = ${p.key}`;
    if (r.source !== p.source || r.destination !== p.to || r.amount !== p.amount) throw new UserError("Start this again.", 409);
    return r.id as string;
  });
  return { id, openingCost: t.openingCost, neverUsed: t.neverUsed };
}

async function ownSend(userId: string, id: string) {
  const [s] = await db()`select * from sends where id = ${id} and user_id = ${userId}`;
  if (!s) throw new UserError("We couldn't find that.", 404);
  return s;
}

/** The transaction for the person to sign. */
export async function buildSend(userId: string, id: string) {
  const s = await ownSend(userId, id);
  if (s.status !== "awaiting_approval") throw new UserError("This has already been sent.", 409);
  const owner = await ownWallet(userId);
  const [t, fees] = await Promise.all([terms(owner, s.destination), relayerLamports()]);
  if (fees < SEND_FEE) {
    console.error("fee wallet is empty: sends are paused");
    throw new UserError("Sending is paused for a moment. Your money hasn't moved. Please try again later.", 503);
  }
  requireFunds(await db().begin((tx) => getBalances(tx, userId)), t.usdc, s.source, s.amount);
  const built = await buildUsdcPayment(owner, s.destination, s.amount, owner);
  await db()`update sends set message = ${built.message}, updated_at = now() where id = ${id} and status = 'awaiting_approval'`;
  return { transaction: built.transaction };
}

export async function submitSend(userId: string, id: string, signed: string) {
  const owner = await ownWallet(userId);
  const { usdc } = await walletBalances(owner);
  await db().begin(async (tx) => {
    await lockUser(tx, userId);
    const [s] = await tx`select * from sends where id = ${id} and user_id = ${userId} for update`;
    if (!s?.message) throw new UserError("Start this again.", 409);
    if (s.status !== "awaiting_approval") return; // already sent
    const t = checkSigned(signed, s.message, owner);
    if (!t) throw new UserError("That approval doesn't match what you're sending.", 400);
    requireFunds(await getBalances(tx, userId), usdc, s.source, s.amount);
    const { signedTx, signature } = cosign(t);
    await move(tx, { userId, from: s.source, to: "send_transit", amount: s.amount, kind: "send", reference: `send:${signature}` });
    await tx`update sends set status = 'sending', signed_tx = ${signedTx}, signature = ${signature}, updated_at = now() where id = ${id}`;
  });
  await settleSend(id);
  const s = await ownSend(userId, id);
  return { status: s.status as string, signature: s.signature as string, error: s.error as string | null };
}

/** Sends (or re-sends) the stored transaction and books what really happened on Solana. */
export async function settleSend(id: string) {
  const [s] = await db()`select * from sends where id = ${id} and status = 'sending'`;
  if (!s) return;
  let out = await transactionOutcome(s.signature, s.signed_tx);
  for (let i = 0; out === "pending" && i < 8; i++) {
    if (i % 3 === 0) await broadcast(s.signed_tx).catch((e) => console.error("send", e));
    await new Promise((r) => setTimeout(r, 1500));
    out = await transactionOutcome(s.signature, s.signed_tx);
  }
  if (out === "pending") return;
  const done = await db().begin(async (tx) => {
    await lockUser(tx, s.user_id);
    const [cur] = await tx`select 1 from sends where id = ${id} and status = 'sending' for update`;
    if (!cur) return false;
    const base = { userId: s.user_id as string, amount: s.amount as bigint, from: "send_transit" as const };
    if (out === "confirmed") {
      await move(tx, { ...base, to: "external", kind: "send_completed", reference: `send_done:${s.signature}` });
      await tx`update sends set status = 'completed', updated_at = now() where id = ${id}`;
      return true;
    }
    await move(tx, { ...base, to: s.source, kind: "send_returned", reference: `send_returned:${s.signature}` });
    await tx`update sends set status = 'failed', error = 'It didn''t go through, so no USDC left your wallet.', updated_at = now() where id = ${id}`;
    return false;
  });
  if (done) await notify(s.user_id, "send", `${formatUsd(s.amount)} sent`, null, `send:${id}`);
}
