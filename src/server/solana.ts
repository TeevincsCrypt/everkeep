import "server-only";
import { createHash } from "node:crypto";
import {
  AddressLookupTableAccount, ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram,
  TransactionInstruction, TransactionMessage, VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { BASE, DOMAIN, SOLANA } from "@/lib/chains";
import { associatedTokenAddress, createAtaIdempotent, pda, TOKEN_PROGRAM } from "@/lib/spl";
import { required } from "./env";

export const connection = () => new Connection(required("SOLANA_RPC_URL"), "confirmed");

export function relayer(): Keypair {
  const raw = required("SOLANA_FEE_PAYER_PRIVATE_KEY").trim();
  return Keypair.fromSecretKey(raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw));
}

const USDC = new PublicKey(SOLANA.usdcMint);
const TOKEN_MESSENGER = new PublicKey(SOLANA.tokenMessengerProgram);
const TRANSMITTER = new PublicKey(SOLANA.messageTransmitterProgram);

export const usdcAccount = (owner: string) => associatedTokenAddress(new PublicKey(owner), USDC);

/** Throws if the RPC can't answer: an unknown balance must never be shown as zero. */
export async function walletBalances(owner: string) {
  const c = connection();
  const [lamports, account] = await Promise.all([c.getBalance(new PublicKey(owner)), c.getAccountInfo(usdcAccount(owner))]);
  return { lamports: BigInt(lamports), usdc: account ? account.data.readBigUInt64LE(64) : 0n };
}

// ── CCTP V2 mint ─────────────────────────────────────────────────────

/** CCTP V2 message layout: the nonce assigned by Circle sits at bytes 12–44. */
export const messageNonce = (message: Buffer) => message.subarray(12, 44);
export const usedNonceAddress = (nonce: Uint8Array) => pda(TRANSMITTER, "used_nonce", nonce);

const discriminator = (name: string) => createHash("sha256").update(name).digest().subarray(0, 8);
const vec = (b: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
};

export function receiveMessageInstruction(p: {
  payer: PublicKey; message: Buffer; attestation: Buffer; recipientTokenAccount: PublicKey; feeRecipient: PublicKey;
}) {
  const ro = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
  const rw = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
  const domain = String(DOMAIN.base);
  const remoteUsdc = Buffer.from(BASE.usdc.slice(2).padStart(64, "0"), "hex");
  return new TransactionInstruction({
    programId: TRANSMITTER,
    data: Buffer.concat([discriminator("global:receive_message"), vec(p.message), vec(p.attestation)]),
    keys: [
      { pubkey: p.payer, isSigner: true, isWritable: true },
      { pubkey: p.payer, isSigner: true, isWritable: false },
      ro(pda(TRANSMITTER, "message_transmitter_authority", TOKEN_MESSENGER.toBytes())),
      ro(pda(TRANSMITTER, "message_transmitter")),
      rw(usedNonceAddress(messageNonce(p.message))),
      ro(TOKEN_MESSENGER),
      ro(SystemProgram.programId),
      ro(pda(TRANSMITTER, "__event_authority")),
      ro(TRANSMITTER),
      ro(pda(TOKEN_MESSENGER, "token_messenger")),
      ro(pda(TOKEN_MESSENGER, "remote_token_messenger", domain)),
      rw(pda(TOKEN_MESSENGER, "token_minter")),
      rw(pda(TOKEN_MESSENGER, "local_token", USDC.toBytes())),
      ro(pda(TOKEN_MESSENGER, "token_pair", domain, remoteUsdc)),
      rw(associatedTokenAddress(p.feeRecipient, USDC)),
      rw(p.recipientTokenAccount),
      rw(pda(TOKEN_MESSENGER, "custody", USDC.toBytes())),
      ro(TOKEN_PROGRAM),
      ro(pda(TOKEN_MESSENGER, "__event_authority")),
      ro(TOKEN_MESSENGER),
    ],
  });
}

async function circleFeeRecipient(c: Connection) {
  const a = await c.getAccountInfo(pda(TOKEN_MESSENGER, "token_messenger"));
  if (!a) throw new Error("CCTP TokenMessenger account not found");
  // discriminator 8, denylister 32, owner 32, pending_owner 32, message_body_version 4, authority_bump 1
  return new PublicKey(a.data.subarray(109, 141));
}

async function lookupTables(c: Connection): Promise<AddressLookupTableAccount[]> {
  const t = (await c.getAddressLookupTable(new PublicKey(SOLANA.cctpLookupTable))).value;
  if (!t) throw new Error("CCTP lookup table not found");
  return [t];
}

export async function sendAsRelayer(c: Connection, instructions: TransactionInstruction[], tables: AddressLookupTableAccount[] = []) {
  const payer = relayer();
  const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash();
  const tx = new VersionedTransaction(
    new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions }).compileToV0Message(tables),
  );
  tx.sign([payer]);
  const signature = await c.sendTransaction(tx, { maxRetries: 5 });
  const { value } = await c.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (value.err) throw new Error(`Solana transaction ${signature} failed: ${JSON.stringify(value.err)}`);
  return signature;
}

/** Everkeep pays for the user's USDC account and the mint. Funds can only go where the burn directed them. */
export async function relayMint(owner: string, message: Buffer, attestation: Buffer) {
  const c = connection();
  const payer = relayer().publicKey;
  const ata = usdcAccount(owner);
  if (!(await c.getAccountInfo(ata))) await sendAsRelayer(c, [createAtaIdempotent(payer, new PublicKey(owner), USDC)]);
  const [feeRecipient, tables] = await Promise.all([circleFeeRecipient(c), lookupTables(c)]);
  return sendAsRelayer(c, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
    receiveMessageInstruction({ payer, message, attestation, recipientTokenAccount: ata, feeRecipient }),
  ], tables);
}

/** The confirmed mint for this nonce, whoever submitted it, with the USDC that actually arrived. */
export async function findMint(nonce: Uint8Array, tokenAccount: string) {
  const c = connection();
  const sigs = await c.getSignaturesForAddress(usedNonceAddress(nonce), { limit: 10 });
  for (const s of sigs.filter((x) => !x.err)) {
    const tx = await c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!tx?.meta) continue;
    const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
    const amountIn = (list: typeof tx.meta.postTokenBalances) =>
      BigInt(list?.find((b) => keys.get(b.accountIndex)?.toBase58() === tokenAccount && b.mint === SOLANA.usdcMint)?.uiTokenAmount.amount ?? "0");
    const received = amountIn(tx.meta.postTokenBalances) - amountIn(tx.meta.preTokenBalances);
    if (received > 0n) return { signature: s.signature, received };
  }
  return null;
}
