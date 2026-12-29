import "server-only";
import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { db } from "./db";
import { sponsorship } from "./env";
import { notify } from "./notify";
import { connection, relayer } from "./solana";

/**
 * One-time SOL for network fees, only after a verified USDC arrival.
 * The signed transaction is stored before it is sent, so a crash can only ever re-send
 * that same transaction (which Solana de-duplicates), never pay twice.
 */
export async function sponsorTransfer(transferId: string) {
  const cfg = sponsorship();
  if (cfg.lamports === 0n) return;
  const id = await db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('gas_sponsorship'))`;
    const [t] = await tx`select user_id, destination_address, received_amount from transfers where id = ${transferId} and status = 'completed'`;
    if (!t || t.received_amount < cfg.minTransfer) return null;
    const [today] = await tx`select count(*)::int as n from gas_sponsorships where created_at > now() - interval '1 day' and status <> 'failed'`;
    if (today.n >= cfg.dailyLimit) {
      console.error("Daily SOL sponsorship limit reached");
      return null;
    }
    const [row] = await tx`insert into gas_sponsorships (user_id, transfer_id, recipient, lamports)
      values (${t.user_id}, ${transferId}, ${t.destination_address}, ${cfg.lamports.toString()})
      on conflict do nothing returning id`;
    return (row?.id as string) ?? null;
  });
  if (id) await settleSponsorship(id);
}

export async function settleSponsorship(id: string) {
  const c = connection();
  await db().begin(async (tx) => {
    const [s] = await tx`select * from gas_sponsorships where id = ${id} and status in ('pending','submitted') for update skip locked`;
    if (!s || s.signed_tx) return;
    const payer = relayer();
    const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash();
    const t = new VersionedTransaction(new TransactionMessage({
      payerKey: payer.publicKey, recentBlockhash: blockhash,
      instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(s.recipient), lamports: s.lamports })],
    }).compileToV0Message());
    t.sign([payer]);
    await tx`update gas_sponsorships set status = 'submitted', signature = ${bs58.encode(t.signatures[0])},
      signed_tx = ${Buffer.from(t.serialize()).toString("base64")}, last_valid_block_height = ${lastValidBlockHeight}, updated_at = now()
      where id = ${id}`;
  });
  const [s] = await db()`select * from gas_sponsorships where id = ${id} and status = 'submitted'`;
  if (!s?.signed_tx) return;

  const deadline = Date.now() + 20_000;
  for (;;) {
    const height = await c.getBlockHeight("finalized");
    const st = (await c.getSignatureStatuses([s.signature], { searchTransactionHistory: true })).value[0];
    if (st?.err) return void (await db()`update gas_sponsorships set status = 'failed', error = 'Transaction failed on Solana', updated_at = now() where id = ${id}`);
    if (st && st.confirmationStatus !== "processed") {
      const done = await db()`update gas_sponsorships set status = 'confirmed', updated_at = now() where id = ${id} and status = 'submitted' returning user_id`;
      if (done[0]) await notify(done[0].user_id, "sponsorship", "Network fees are on us", "We added a little SOL to your wallet so you can get started.", `sponsorship:${id}`);
      return;
    }
    // Past its last valid block at finalized commitment and never seen: it can no longer land.
    if (!st && height > Number(s.last_valid_block_height)) {
      await db()`update gas_sponsorships set status = 'failed', error = 'Expired before confirmation', updated_at = now() where id = ${id}`;
      return;
    }
    if (Date.now() > deadline) return;
    await c.sendRawTransaction(Buffer.from(s.signed_tx, "base64"), { skipPreflight: true }).catch((e) => console.error("sponsorship send", e));
    await new Promise((r) => setTimeout(r, 1500));
  }
}
