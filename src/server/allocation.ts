import "server-only";
import { db } from "./db";
import { UserError } from "./http";
import { type Account, earmarked, getBalances, lockUser, move } from "./ledger";
import { walletBalances } from "./solana";
import { fundRoundups } from "./vault";

/**
 * Earmark USDC that is really in the user's wallet. Nothing moves on-chain here, which is why
 * the on-chain balance is read fresh and is the hard limit.
 */
export async function allocate(userId: string, p: { bucket: "spending" | "investment"; direction: "in" | "out"; amount: bigint; key: string }) {
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  if (!w) throw new UserError("Set up your Solana wallet first.");
  const onchain = p.direction === "in" ? (await walletBalances(w.address)).usdc : 0n;
  await db().begin(async (tx) => {
    await lockUser(tx, userId);
    const b = await getBalances(tx, userId);
    const reference = `allocate:${userId}:${p.key}`;
    const [seen] = await tx`select 1 from ledger_transactions where reference = ${reference}`;
    if (seen) return;
    if (p.direction === "in" && p.amount > onchain - earmarked(b)) throw new UserError("That's more than you have available to allocate.", 409);
    const [from, to]: [Account, Account] = p.direction === "in" ? ["wallet", p.bucket] : [p.bucket, "wallet"];
    await move(tx, { userId, from, to, amount: p.amount, kind: `allocate_${p.direction}`, reference });
    if (p.bucket === "investment" && p.direction === "in") await fundRoundups(tx, userId);
  });
}
