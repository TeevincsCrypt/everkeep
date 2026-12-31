/** The few SPL Token instructions Everkeep needs, hand-encoded to avoid a vulnerable dependency chain. */
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

export const pda = (program: PublicKey, ...seeds: (string | Uint8Array)[]) =>
  PublicKey.findProgramAddressSync(seeds.map((s) => (typeof s === "string" ? new TextEncoder().encode(s) : s)), program)[0];

export const associatedTokenAddress = (owner: PublicKey, mint: PublicKey, program = TOKEN_PROGRAM) =>
  pda(ATA_PROGRAM, owner.toBytes(), program.toBytes(), mint.toBytes());

/** Create the token account if it doesn't exist; succeeds either way. */
export function createAtaIdempotent(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    data: Buffer.from([1]),
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: associatedTokenAddress(owner, mint), isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
  });
}

export function transferChecked(p: { source: PublicKey; mint: PublicKey; destination: PublicKey; owner: PublicKey; amount: bigint; decimals: number }) {
  const data = Buffer.alloc(10);
  data[0] = 12;
  // Not writeBigUInt64LE: this also runs in browsers, where Buffer doesn't have it.
  new DataView(data.buffer, data.byteOffset).setBigUint64(1, p.amount, true);
  data[9] = p.decimals;
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM, data,
    keys: [
      { pubkey: p.source, isSigner: false, isWritable: true }, { pubkey: p.mint, isSigner: false, isWritable: false },
      { pubkey: p.destination, isSigner: false, isWritable: true }, { pubkey: p.owner, isSigner: true, isWritable: false },
    ],
  });
}
