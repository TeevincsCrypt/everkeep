// Compares our hand-built CCTP mint with real Base → Solana mints. Run with: LIVE=1 npx vitest run tests/live-chain.test.ts
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { expect, it, vi } from "vitest";
import { isMainnet, network, NETWORKS, SOLANA } from "@/lib/chains";
import { pda } from "@/lib/spl";
import { transferTerms } from "@/server/cctp";
import { findMint, messageNonce, receiveMessageInstruction } from "@/server/solana";

vi.mock("server-only", () => ({}));
const live = process.env.LIVE ? it : it.skip;
/** Public endpoints limit how fast we may ask. Waits and asks again on that reply only. */
const patient = async <T,>(fn: () => Promise<T>, tries = 5): Promise<T> => fn().catch(async (e) => {
  if (!/429/.test(e.message) || tries <= 1) throw e;
  await new Promise((r) => setTimeout(r, 6000));
  return patient(fn, tries - 1);
});

live("matches a real mint byte for byte", async () => {
  process.env.SOLANA_RPC_URL ??= isMainnet ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";
  const c = new Connection(process.env.SOLANA_RPC_URL, "confirmed");
  const messenger = new PublicKey(SOLANA.tokenMessengerProgram);
  const pair = pda(messenger, "token_pair", "6", Buffer.from(network("base").usdc.slice(2).padStart(64, "0"), "hex"));
  const state = await c.getAccountInfo(pda(messenger, "token_messenger"));
  const feeRecipient = new PublicKey(state!.data.subarray(109, 141));
  let checked = 0;
  for (const s of (await c.getSignaturesForAddress(pair, { limit: 40 })).filter((x) => !x.err)) {
    const tx = await c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch((e) => {
      if (/Transaction version/.test(e.message)) return null; // web3.js can't decode v1; compare against another mint
      throw e;
    });
    if (!tx) continue;
    const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta!.loadedAddresses });
    const ix = tx.transaction.message.compiledInstructions.find((i) => keys.get(i.programIdIndex)?.toBase58() === SOLANA.messageTransmitterProgram);
    if (!ix) continue;
    const data = Buffer.from(ix.data), accounts = ix.accountKeyIndexes.map((i) => keys.get(i)!);
    const len = data.readUInt32LE(8), message = data.subarray(12, 12 + len), attestation = data.subarray(16 + len);
    const ours = receiveMessageInstruction({ payer: accounts[0], message, attestation, recipientTokenAccount: accounts[15], feeRecipient });
    expect(bs58.encode(ours.data)).toBe(bs58.encode(data));
    const theirs = accounts.map(String);
    theirs[1] = theirs[0]; // caller may differ from payer
    expect(ours.keys.map((k) => k.pubkey.toBase58())).toEqual(theirs);
    const found = await patient(() => findMint(messageNonce(message), theirs[15]));
    expect(found?.signature).toBe(s.signature);
    expect(found!.received).toBeGreaterThan(0n);
    if (++checked === 2) break;
  }
  expect(checked).toBeGreaterThan(0);
  for (const n of NETWORKS) expect((await transferTerms(200_000_000n, n)).maxFee).toBeLessThan(1_000_000n);
}, 55_000);

live.each(NETWORKS.map((n) => [n.key, n] as const))("can deliver from %s", async (_, n) => {
  const c = new Connection(process.env.SOLANA_RPC_URL ?? (isMainnet ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com"), "confirmed");
  const payer = Keypair.generate(), message = Buffer.alloc(376, 7);
  message.writeUInt32BE(n.domain, 4);
  Buffer.from(n.usdc.slice(2).padStart(64, "0"), "hex").copy(message, 152);
  const ix = receiveMessageInstruction({ payer: payer.publicKey, message, attestation: Buffer.alloc(130, 1), recipientTokenAccount: PublicKey.unique(), feeRecipient: PublicKey.unique() });
  // Circle's own accounts for this network and its USDC must already exist on Solana.
  const [remote, pair] = await c.getMultipleAccountsInfo([ix.keys[10].pubkey, ix.keys[13].pubkey]);
  expect(remote && pair).toBeTruthy();
  const table = (await c.getAddressLookupTable(new PublicKey(SOLANA.cctpLookupTable))).value!;
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: PublicKey.unique().toBase58(), instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }), ix] }).compileToV0Message([table]));
  tx.sign([payer]);
  const size = tx.serialize().length;
  console.log(n.key, size);
  expect(size).toBeLessThanOrEqual(1232);
}, 30_000);
