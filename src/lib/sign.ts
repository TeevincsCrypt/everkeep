"use client";
import { VersionedTransaction } from "@solana/web3.js";
import { injectedSolanaWallets, keypairFromWords, unlockWords } from "./browser-wallet";

/** Signs with the person's own wallet: password for an Everkeep wallet, or their extension. */
export async function signTransaction(base64: string, address: string, type: "everkeep" | "external", password: string): Promise<string> {
  const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  let signed = tx;
  if (type === "everkeep") {
    const kp = keypairFromWords(await unlockWords(password));
    if (kp.publicKey.toBase58() !== address) throw new Error("This browser holds a different wallet. Restore the right one in Settings.");
    signed.sign([kp]);
  } else {
    let found = null;
    for (const w of injectedSolanaWallets()) {
      await w.provider.connect().catch(() => {});
      if (w.provider.publicKey?.toString() === address) { found = w.provider; break; }
    }
    if (!found) throw new Error("Open the Solana wallet you linked, switch to the right account and try again.");
    signed = await found.signTransaction(tx);
  }
  return btoa(String.fromCharCode(...signed.serialize()));
}
