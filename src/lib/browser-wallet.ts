"use client";
/**
 * Everkeep wallet: a standard Solana keypair made in this browser from 12 recovery words.
 * The words are encrypted with the person's password and kept in this browser only.
 * They are never sent to Everkeep. The same words open the same wallet in Phantom or Solflare.
 */
import { hmac } from "@noble/hashes/hmac.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { Keypair } from "@solana/web3.js";

const KEY = "everkeep.wallet.v1";
const ITERATIONS = 600_000;
type Stored = { address: string; salt: string; iv: string; data: string };

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const newRecoveryWords = () => generateMnemonic(wordlist, 128);
export const normalizeWords = (s: string) => s.trim().toLowerCase().split(/\s+/).join(" ");
export const validWords = (s: string) => validateMnemonic(normalizeWords(s), wordlist);

/** SLIP-0010 ed25519 at m/44'/501'/0'/0', the path Phantom and Solflare use. */
export function keypairFromWords(words: string): Keypair {
  let I = hmac(sha512, new TextEncoder().encode("ed25519 seed"), mnemonicToSeedSync(normalizeWords(words)));
  for (const index of [44, 501, 0, 0]) {
    const data = new Uint8Array(37);
    data.set(I.subarray(0, 32), 1);
    new DataView(data.buffer).setUint32(33, index + 0x80000000);
    I = hmac(sha512, I.subarray(32), data);
  }
  return Keypair.fromSeed(I.slice(0, 32));
}

async function cipherKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function saveWallet(words: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clean = normalizeWords(words);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cipherKey(password, salt), new TextEncoder().encode(clean));
  const address = keypairFromWords(clean).publicKey.toBase58();
  const stored: Stored = { address, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) };
  localStorage.setItem(KEY, JSON.stringify(stored));
  return address;
}

export function storedWalletAddress(): string | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null)?.address ?? null;
  } catch {
    return null;
  }
}

export async function unlockWords(password: string): Promise<string> {
  const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
  if (!s) throw new Error("This browser doesn't have your Everkeep wallet. Restore it with your recovery words.");
  try {
    const words = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) }, await cipherKey(password, unb64(s.salt)), unb64(s.data));
    return new TextDecoder().decode(words);
  } catch {
    throw new Error("That password isn't right.");
  }
}

export const signWithWords = (words: string, message: string) =>
  ed25519.sign(new TextEncoder().encode(message), keypairFromWords(words).secretKey.slice(0, 32));

// ── Existing Solana wallets (Phantom, Solflare, Backpack) ────────────
export type InjectedSolana = {
  connect(): Promise<unknown>;
  publicKey: { toString(): string } | null;
  signMessage(m: Uint8Array, enc?: string): Promise<{ signature: Uint8Array } | Uint8Array>;
  signTransaction<T>(tx: T): Promise<T>;
};
export function injectedSolanaWallets(): { name: string; provider: InjectedSolana }[] {
  const w = window as unknown as { phantom?: { solana?: InjectedSolana }; solflare?: InjectedSolana; backpack?: InjectedSolana };
  return [
    { name: "Phantom", provider: w.phantom?.solana }, { name: "Solflare", provider: w.solflare }, { name: "Backpack", provider: w.backpack },
  ].filter((x): x is { name: string; provider: InjectedSolana } => !!x.provider);
}
