import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, type TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { expect, it } from "vitest";
import { SOLANA } from "@/lib/chains";
import { isExactSend } from "@/lib/check-send";
import { associatedTokenAddress, createAtaIdempotent, transferChecked } from "@/lib/spl";

const [fees, me, friend, thief] = Array.from({ length: 4 }, () => Keypair.generate().publicKey);
const mint = new PublicKey(SOLANA.usdcMint);
const pay = (to: PublicKey, amount = 5_000_000n) => transferChecked({ source: associatedTokenAddress(me, mint), mint, destination: associatedTokenAddress(to, mint), owner: me, amount, decimals: 6 });
const make = (instructions: TransactionInstruction[], payerKey = fees) => Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey, recentBlockhash: PublicKey.default.toBase58(), instructions }).compileToV0Message()).serialize()).toString("base64");
const want = { owner: me.toBase58(), to: friend.toBase58(), amount: 5_000_000n };
const budget = ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }), open = createAtaIdempotent(me, friend, mint);

it("signs only the exact amount to the exact address", () => {
  expect(isExactSend(make([budget, open, pay(friend)]), want)).toBe(true);
  expect(isExactSend(make([budget, open, pay(thief)]), want)).toBe(false);
  expect(isExactSend(make([budget, open, pay(friend, 5_000_001n)]), want)).toBe(false);
  expect(isExactSend(make([budget, open, pay(friend), pay(friend)]), want)).toBe(false);
  expect(isExactSend(make([budget, open, pay(friend), SystemProgram.transfer({ fromPubkey: me, toPubkey: thief, lamports: 1 })]), want)).toBe(false);
  expect(isExactSend(make([budget, createAtaIdempotent(me, thief, mint), pay(friend)]), want)).toBe(false);
  expect(isExactSend(make([budget, open, pay(friend)], me), want)).toBe(false);
  expect(isExactSend(make([budget, open]), want)).toBe(false);
  expect(isExactSend("nonsense", want)).toBe(false);
});
