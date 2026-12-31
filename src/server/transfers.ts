import "server-only";
import { MIN_TRANSFER, network, type NetworkKey } from "@/lib/chains";
import { formatUsd } from "@/lib/money";
import { requireMoneyAccess } from "./access";
import { checkBurn, fetchAttestation, transferTerms } from "./cctp";
import { db } from "./db";
import { feeReserve, maxPayment, sponsorship } from "./env";
import { UserError } from "./http";
import { notify } from "./notify";
import { connection, findMint, messageNonce, relayerLamports, relayMint, usdcAccount, usedNonceAddress } from "./solana";
import { sponsorTransfer } from "./sponsorship";

const hexAccount = (owner: string) => `0x${Buffer.from(usdcAccount(owner).toBytes()).toString("hex")}` as `0x${string}`;

async function userWallets(userId: string) {
  const rows = await db()`select chain, address from wallets where user_id = ${userId}`;
  const find = (c: string) => rows.find((r) => r.chain === c)?.address as string | undefined;
  // The 'base' row is the person's Ethereum-style address, which is the same on every network we support.
  return { evm: find("base"), solana: find("solana") };
}

export async function quoteTransfer(userId: string, amount: bigint, from: NetworkKey = "base") {
  if (amount < MIN_TRANSFER) throw new UserError(`The smallest transfer is ${formatUsd(MIN_TRANSFER)}.`);
  if (amount > maxPayment()) throw new UserError(`The most you can move at once is ${formatUsd(maxPayment())}.`);
  await requireMoneyAccess(userId);
  const w = await userWallets(userId);
  if (!w.solana) throw new UserError("Set up your Solana wallet first.");
  // USDC that has been sent must be deliverable, so nothing starts unless the fee wallet can finish it.
  const [terms, fees] = await Promise.all([transferTerms(amount, network(from)), relayerLamports()]);
  if (fees < feeReserve) {
    console.error(`FEE WALLET LOW: ${fees} lamports, transfers are paused`);
    throw new UserError("Transfers are paused for a moment while we top up our side. Your USDC hasn't moved.", 503);
  }
  const cfg = sponsorship();
  const [used] = await db()`select 1 from gas_sponsorships where (user_id = ${userId} or recipient = ${w.solana}) and status <> 'failed'`;
  const eligible = !used && cfg.lamports > 0n && fees >= feeReserve + cfg.lamports && amount - terms.maxFee >= cfg.minTransfer;
  return { amount, ...terms, minReceived: amount - terms.maxFee, destination: w.solana, sponsoredLamports: eligible ? cfg.lamports : 0n };
}

/** Records the intent and returns the exact, server-computed contract arguments to sign. */
export async function createTransfer(userId: string, amount: bigint, from: NetworkKey) {
  const w = await userWallets(userId);
  if (!w.evm) throw new UserError("Connect the wallet that holds your USDC first.");
  const q = await quoteTransfer(userId, amount, from);
  const [t] = await db()`insert into transfers (user_id, source_chain, source_address, destination_address, destination_token_account, amount, max_fee, min_finality)
    values (${userId}, ${from}, ${w.evm}, ${q.destination}, ${usdcAccount(q.destination).toBase58()}, ${amount.toString()}, ${q.maxFee.toString()}, ${q.minFinality})
    returning id`;
  return { id: t.id as string, burn: { amount, mintRecipient: hexAccount(q.destination), maxFee: q.maxFee, minFinality: q.minFinality } };
}

export async function submitBurn(userId: string, id: string, hash: string) {
  const [taken] = await db()`select id, user_id from transfers where burn_tx = ${hash}`;
  if (taken?.id === id && taken.user_id === userId) return;
  if (taken) throw new UserError("That transaction is already attached to a transfer.", 409);
  const rows = await db()`update transfers set burn_tx = ${hash}, status = 'burn_submitted', error = null, updated_at = now()
    where id = ${id} and user_id = ${userId} and status in ('awaiting_signature','burn_submitted') returning id`;
  if (!rows.length) throw new UserError("This transfer can't be updated any more.", 409);
}

/**
 * Moves a transfer forward as far as the chains allow. Each step re-checks chain state, so it is
 * safe to call repeatedly. A short lease stops two callers from relaying the same mint at once.
 */
export async function advanceTransfer(id: string) {
  const [t] = await db()`update transfers set lease_until = now() + interval '90 seconds'
    where id = ${id} and status in ('burn_submitted','awaiting_attestation','minting')
      and (lease_until is null or lease_until < now()) returning *`;
  if (!t) return;
  let status = t.status as string;
  try {
    if (status === "burn_submitted") {
      const r = await checkBurn(t.burn_tx, { source: t.source_chain, from: t.source_address, tokenAccountHex: hexAccount(t.destination_address), amount: t.amount });
      if (r.state === "pending") return;
      if (r.state === "invalid") {
        // Release the hash, so a wrong claim can't block the transfer it really belongs to.
        // Not 'failed': the person can sign again or supply the right transaction.
        await db()`update transfers set status = 'awaiting_signature', error = ${r.reason}, burn_tx = null, updated_at = now() where id = ${id}`;
        return;
      }
      await db()`update transfers set status = ${(status = "awaiting_attestation")}, updated_at = now() where id = ${id}`;
    }
    if (status === "awaiting_attestation") {
      const a = await fetchAttestation(t.burn_tx, t.source_chain);
      if (!a) return;
      t.attestation_message = a.message.toString("hex");
      t.attestation = a.attestation.toString("hex");
      await db()`update transfers set status = ${(status = "minting")}, attestation_message = ${t.attestation_message}, attestation = ${t.attestation},
        cctp_nonce = ${messageNonce(a.message).toString("hex")}, updated_at = now() where id = ${id}`;
    }
    const message = Buffer.from(t.attestation_message, "hex");
    const nonce = messageNonce(message);
    if (!(await connection().getAccountInfo(usedNonceAddress(nonce))))
      await relayMint(t.destination_address, message, Buffer.from(t.attestation, "hex"));
    const mint = await findMint(nonce, t.destination_token_account);
    if (!mint) return; // RPC hasn't indexed it yet
    await db()`update transfers set status = 'completed', mint_tx = ${mint.signature}, received_amount = ${mint.received.toString()},
      error = null, completed_at = now(), updated_at = now() where id = ${id} and status = 'minting'`;
    await notify(t.user_id, "transfer", `${formatUsd(mint.received)} arrived on Solana`, "It's in your own wallet, ready to allocate.", `transfer:${id}`);
    await sponsorTransfer(id).catch((e) => console.error("sponsorship", e));
  } finally {
    await db()`update transfers set lease_until = null where id = ${id}`;
  }
}
