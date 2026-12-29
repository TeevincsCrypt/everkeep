// Creates the wallet that pays Solana network fees and saves its key to .env.local. Prints only the public address.
import { appendFile, readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const file = new URL("../.env.local", import.meta.url);
const current = await readFile(file, "utf8").catch(() => "");
const existing = current.match(/^SOLANA_FEE_PAYER_PRIVATE_KEY=(.+)$/m)?.[1]?.trim();
const key = existing ? Keypair.fromSecretKey(bs58.decode(existing)) : Keypair.generate();
if (!existing) await appendFile(file, `${current && !current.endsWith("\n") ? "\n" : ""}SOLANA_FEE_PAYER_PRIVATE_KEY=${bs58.encode(key.secretKey)}\n`, { mode: 0o600 });
console.log(`${existing ? "Already set" : "Saved to .env.local"}. Send SOL to: ${key.publicKey.toBase58()}`);
