import { ComputeBudgetProgram, PublicKey, type TransactionInstruction, VersionedTransaction } from "@solana/web3.js";
import { SOLANA } from "./chains";
import { associatedTokenAddress, createAtaIdempotent, transferChecked } from "./spl";

/**
 * Runs in the browser before anything is signed: the transaction may only send this amount of USDC to this address.
 * Even if Everkeep's server were compromised, it couldn't swap in a different recipient unnoticed.
 */
export function isExactSend(base64: string, p: { owner: string; to: string; amount: bigint }): boolean {
  try {
    const { message } = VersionedTransaction.deserialize(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
    if (message.addressTableLookups.length) return false;
    const [owner, to, mint] = [new PublicKey(p.owner), new PublicKey(p.to), new PublicKey(SOLANA.usdcMint)];
    const keys = message.staticAccountKeys;
    const open = createAtaIdempotent(owner, to, mint);
    const pay = transferChecked({ source: associatedTokenAddress(owner, mint), mint, destination: associatedTokenAddress(to, mint), owner, amount: p.amount, decimals: 6 });
    let paid = 0;
    for (const ix of message.compiledInstructions) {
      const same = (want: TransactionInstruction) =>
        keys[ix.programIdIndex].equals(want.programId) && Buffer.from(ix.data).equals(Buffer.from(want.data)) &&
        ix.accountKeyIndexes.length === want.keys.length && want.keys.every((k, i) => keys[ix.accountKeyIndexes[i]].equals(k.pubkey));
      if (same(pay)) paid++;
      else if (!keys[ix.programIdIndex].equals(ComputeBudgetProgram.programId) && !same(open)) return false;
    }
    // The person must not be the one paying the network fee: that is Everkeep's part.
    return paid === 1 && !keys[0].equals(owner);
  } catch {
    return false;
  }
}
