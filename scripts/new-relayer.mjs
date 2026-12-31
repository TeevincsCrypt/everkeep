// Creates the wallet that pays Solana network fees. Prints only the public address.
// The key is saved to .env.local, or to .env.live.local with --live, so demo and real keys never share a file.
import { appendFile, readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const name = process.argv.includes("--live") ? "../.env.live.local" : "../.env.local";
const file = new URL(name, import.meta.url);
const current = await readFile(file, "utf8").catch(() => "");
const existing = current.match(/^SOLANA_FEE_PAYER_PRIVATE_KEY=(.+)$/m)?.[1]?.trim();
const key = existing ? Keypair.fromSecretKey(bs58.decode(existing)) : Keypair.generate();
if (!existing) await appendFile(file, `${current && !current.endsWith("\n") ? "\n" : ""}SOLANA_FEE_PAYER_PRIVATE_KEY=${bs58.encode(key.secretKey)}\n`, { mode: 0o600 });
console.log(`${existing ? "Already set" : `Saved to ${name.slice(3)}`}. Send SOL to: ${key.publicKey.toBase58()}`);
