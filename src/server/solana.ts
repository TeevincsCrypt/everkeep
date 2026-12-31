import "server-only";
import { createHash } from "node:crypto";
import {
  AddressLookupTableAccount, ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram,
  TransactionInstruction, TransactionMessage, VersionedTransaction,
} from "@solana/web3.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { isMainnet, SOLANA } from "@/lib/chains";
import { associatedTokenAddress, createAtaIdempotent, pda, TOKEN_PROGRAM, transferChecked } from "@/lib/spl";
import { required } from "./env";

export const connection = () => new Connection(required("SOLANA_RPC_URL"), "confirmed");

export function relayer(): Keypair {
  const raw = required("SOLANA_FEE_PAYER_PRIVATE_KEY").trim();
  return Keypair.fromSecretKey(raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw));
}

export const relayerLamports = async () => BigInt(await connection().getBalance(relayer().publicKey));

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

/** Extra fee per compute unit. Mainnet is busier; at these limits it stays well under a cent. */
const PRIORITY = isMainnet ? 100_000 : 20_000;

// ── CCTP V2 mint ─────────────────────────────────────────────────────

/** CCTP V2 message layout: source network at bytes 4–8, Circle's nonce at 12–44, and the burned token at 152–184. */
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
  // Read from Circle's signed message, so the accounts always match where the money came from.
  const domain = String(p.message.readUInt32BE(4));
  const remoteUsdc = p.message.subarray(152, 184);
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
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY }),
    receiveMessageInstruction({ payer, message, attestation, recipientTokenAccount: ata, feeRecipient }),
  ], tables);
}

type TokenBalance = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } };

/** Token balances before and after a confirmed transaction. Raw RPC, because web3.js 1.x can't decode version 1 transactions. */
async function tokenBalances(signature: string) {
  const res = await fetch(connection().rpcEndpoint, {
    method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 }] }),
  });
  if (!res.ok) throw new Error(`Solana RPC returned ${res.status}`);
  const { result, error } = await res.json();
  if (error) throw new Error(`Solana RPC: ${error.message}`);
  if (!result?.meta || result.meta.err) return null;
  // jsonParsed lists every account, including those loaded from lookup tables, in balance-index order.
  const keys: string[] = result.transaction.message.accountKeys.map((k: { pubkey: string }) => k.pubkey);
  return { keys, pre: (result.meta.preTokenBalances ?? []) as TokenBalance[], post: (result.meta.postTokenBalances ?? []) as TokenBalance[] };
}

/** The confirmed mint for this nonce, whoever submitted it, with the USDC that actually arrived. */
export async function findMint(nonce: Uint8Array, tokenAccount: string) {
  const sigs = await connection().getSignaturesForAddress(usedNonceAddress(nonce), { limit: 10 });
  for (const s of sigs.filter((x) => !x.err)) {
    const tx = await tokenBalances(s.signature);
    if (!tx) continue;
    const amountIn = (list: TokenBalance[]) =>
      BigInt(list.find((b) => tx.keys[b.accountIndex] === tokenAccount && b.mint === SOLANA.usdcMint)?.uiTokenAmount.amount ?? "0");
    const received = amountIn(tx.post) - amountIn(tx.pre);
    if (received > 0n) return { signature: s.signature, received };
  }
  return null;
}

// ── Transactions the person signs ────────────────────────────────────

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

/** Who is on the other end of a send, and what it costs to open a USDC account for them if they have none. */
export async function recipient(address: string) {
  const c = connection();
  const key = new PublicKey(address);
  // Addresses made by programs have no private key behind them, so most can't pass money on.
  if (!PublicKey.isOnCurve(key.toBytes())) return { isWallet: false, canReceive: false, neverUsed: false, openingCost: 0n, walletMinimum: 0n };
  const [[account, usdc], opening, minimum] = await Promise.all([
    c.getMultipleAccountsInfo([key, usdcAccount(address)]), c.getMinimumBalanceForRentExemption(165), c.getMinimumBalanceForRentExemption(0),
  ]);
  return {
    isWallet: !account || (account.owner.equals(SystemProgram.programId) && !account.executable),
    // Token account layout: owner at bytes 32-64, state at 108 (2 is frozen, which Circle can do).
    canReceive: !usdc || (usdc.data[108] === 1 && usdc.data.subarray(32, 64).equals(key.toBuffer())),
    neverUsed: !account && !usdc,
    openingCost: usdc ? 0n : BigInt(opening),
    /** Solana refuses to leave a wallet holding less than this, unless it is emptied. */
    walletMinimum: BigInt(minimum),
  };
}

/**
 * USDC from the user to `payAddress`. Everkeep is fee payer; the user is the only one who can authorise the transfer.
 * `opener` pays to open the recipient's USDC account if needed. For addresses people choose it must be the sender:
 * whoever owns that account can close it and keep the deposit, which would drain the fee wallet.
 */
export async function buildUsdcPayment(owner: string, payAddress: string, amount: bigint, opener?: string) {
  const c = connection();
  const payer = relayer().publicKey;
  const [from, to] = [new PublicKey(owner), new PublicKey(payAddress)];
  const { blockhash } = await c.getLatestBlockhash();
  const message = new TransactionMessage({
    payerKey: payer, recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY }),
      createAtaIdempotent(opener ? new PublicKey(opener) : payer, to, USDC),
      transferChecked({ source: associatedTokenAddress(from, USDC), mint: USDC, destination: associatedTokenAddress(to, USDC), owner: from, amount, decimals: 6 }),
    ],
  }).compileToV0Message();
  return { transaction: b64(new VersionedTransaction(message).serialize()), message: b64(message.serialize()) };
}

/** Accepts only the exact message we issued, carrying a valid signature from `owner`. */
export function checkSigned(signedBase64: string, expectedMessage: string, owner: string): VersionedTransaction | null {
  try {
    const tx = VersionedTransaction.deserialize(Buffer.from(signedBase64, "base64"));
    const message = tx.message.serialize();
    if (b64(message) !== expectedMessage) return null;
    const i = tx.message.staticAccountKeys.findIndex((k) => k.toBase58() === owner);
    if (i < 0 || i >= tx.message.header.numRequiredSignatures) return null;
    return ed25519.verify(tx.signatures[i], message, new PublicKey(owner).toBytes()) ? tx : null;
  } catch {
    return null;
  }
}
export function cosign(tx: VersionedTransaction) {
  tx.sign([relayer()]);
  return { signedTx: b64(tx.serialize()), signature: bs58.encode(tx.signatures[0]) };
}
export const signatureOf = (tx: VersionedTransaction) => bs58.encode(tx.signatures[0]);
export const broadcast = (signedTx: string) => connection().sendRawTransaction(Buffer.from(signedTx, "base64"), { maxRetries: 5 });

/** 'dead' means it never landed and no longer can, so the money can safely be released. */
export async function transactionOutcome(signature: string, signedTx: string): Promise<"confirmed" | "failed" | "dead" | "pending"> {
  const c = connection();
  const { recentBlockhash } = VersionedTransaction.deserialize(Buffer.from(signedTx, "base64")).message;
  // Order matters: expiry is read first, so a transaction landing in between is still seen below.
  const alive = (await c.isBlockhashValid(recentBlockhash, { commitment: "finalized" })).value;
  const s = (await c.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
  if (s?.err) return "failed";
  if (s && s.confirmationStatus !== "processed") return "confirmed";
  return s || alive ? "pending" : "dead";
}

/** What a confirmed transaction really did to the owner's balance of one token. */
export async function tokenDelta(signature: string, owner: string, mint: string) {
  const tx = await tokenBalances(signature);
  if (!tx) return null;
  const sum = (l: TokenBalance[]) => l.filter((b) => b.owner === owner && b.mint === mint).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
  const decimals = [...tx.post, ...tx.pre].find((b) => b.mint === mint)?.uiTokenAmount.decimals ?? null;
  return { delta: sum(tx.post) - sum(tx.pre), decimals };
}
