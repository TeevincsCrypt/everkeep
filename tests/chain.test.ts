import { AddressLookupTableAccount, ComputeBudgetProgram, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { keypairFromWords, newRecoveryWords, signWithWords, validWords } from "@/lib/browser-wallet";
import { selectTerms } from "@/server/cctp";
import { messageNonce, receiveMessageInstruction, usdcAccount } from "@/server/solana";

vi.mock("server-only", () => ({}));

describe("Everkeep wallet", () => {
  it("derives a stable key and signs verifiably", () => {
    const words = newRecoveryWords();
    expect(validWords(words)).toBe(true);
    expect(validWords("not real words")).toBe(false);
    const kp = keypairFromWords(words);
    expect(keypairFromWords(`  ${words.toUpperCase()} `).publicKey.equals(kp.publicKey)).toBe(true);
    expect(ed25519.verify(signWithWords(words, "hello"), new TextEncoder().encode("hello"), kp.publicKey.toBytes())).toBe(true);
  });
  it("matches the published Solana address for the standard test phrase", () => {
    const words = `${"abandon ".repeat(11)}about`;
    expect(keypairFromWords(words).publicKey.toBase58()).toBe("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
  });
});

describe("CCTP", () => {
  it("rounds fees up and prefers the fast route", () => {
    const t = selectTerms(200_000_000n, [{ finalityThreshold: 2000, minimumFee: 0 }, { finalityThreshold: 1000, minimumFee: 1.3 }]);
    expect(t).toMatchObject({ fast: true, minFinality: 1000, fee: 26_000n, maxFee: 31_200n });
    expect(selectTerms(200_000_000n, [{ finalityThreshold: 2000, minimumFee: 0 }])).toMatchObject({ fast: false, fee: 0n, maxFee: 0n });
    expect(selectTerms(1n, [{ finalityThreshold: 1000, minimumFee: 1 }]).fee).toBe(1n);
  });
  it("fits the mint in one transaction using a lookup table", () => {
    const payer = Keypair.generate();
    const message = Buffer.alloc(376, 7);
    const ix = receiveMessageInstruction({
      payer: payer.publicKey, message, attestation: Buffer.alloc(130, 1),
      recipientTokenAccount: usdcAccount(Keypair.generate().publicKey.toBase58()), feeRecipient: Keypair.generate().publicKey,
    });
    expect(ix.keys).toHaveLength(20);
    expect(messageNonce(message)).toHaveLength(32);
    const fixed = ix.keys.filter((k, i) => !k.isSigner && i !== 4 && i !== 15).map((k) => k.pubkey);
    const table = new AddressLookupTableAccount({
      key: PublicKey.unique(), state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: fixed },
    });
    const build = (t: AddressLookupTableAccount[]) => {
      const tx = new VersionedTransaction(new TransactionMessage({
        payerKey: payer.publicKey, recentBlockhash: PublicKey.unique().toBase58(),
        instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }), ix],
      }).compileToV0Message(t));
      tx.sign([payer]);
      return tx.serialize().length;
    };
    expect(build([table])).toBeLessThan(1232);
  });
});
