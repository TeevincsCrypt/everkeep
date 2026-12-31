// Read-only checks before a production build. A connection to the wrong network stops the deploy; anything else is only reported.
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const mainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta";
const want = mainnet
  ? { genesis: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", chain: 8453, base: "https://mainnet.base.org", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", messenger: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d" }
  : { genesis: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", chain: 84532, base: "https://sepolia.base.org", usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", messenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA" };
const say = (m) => console.log(`Network check: ${m}`);
let wrong = false;

async function rpc(url, method, params = []) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(10_000) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) throw new Error(`HTTP ${res.status} ${data?.error?.message ?? ""}`);
  return data.result;
}
// RPC addresses can contain a key, so errors name the service, never the URL.
const attempt = (name, fn) => fn().catch((e) => say(`couldn't check ${name} (${e.name === "Error" ? e.message : e.name})`));

const solana = process.env.SOLANA_RPC_URL;
await Promise.all([
  attempt("Solana", async () => {
    if (!solana) return say("PROBLEM: SOLANA_RPC_URL is not set");
    const ok = (await rpc(solana, "getGenesisHash")) === want.genesis;
    wrong ||= !ok;
    say(ok ? `Solana connection is ${mainnet ? "mainnet" : "devnet"}` : "PROBLEM: SOLANA_RPC_URL is on a different network");
  }),
  attempt("fee wallet", async () => {
    const raw = process.env.SOLANA_FEE_PAYER_PRIVATE_KEY?.trim();
    if (!raw || !solana) return say("PROBLEM: no fee wallet set, transfers are off");
    let key;
    try { key = Keypair.fromSecretKey(raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw)); } catch { return say("PROBLEM: the fee wallet key isn't valid"); }
    const address = key.publicKey.toBase58();
    const { value } = await rpc(solana, "getBalance", [address]);
    say(`fee wallet ${address} holds ${value / 1e9} SOL${value < 20_000_000 ? ". PROBLEM: too little, transfers are off until it is topped up" : ""}`);
  }),
  attempt("Base", async () => {
    const url = process.env.BASE_RPC_URL || want.base;
    const chain = Number(await rpc(url, "eth_chainId"));
    if (chain !== want.chain) { wrong = true; return say(`PROBLEM: BASE_RPC_URL is on chain ${chain}, expected ${want.chain}`); }
    const code = await Promise.all([want.usdc, want.messenger].map((a) => rpc(url, "eth_getCode", [a, "latest"])));
    if (code.some((c) => c === "0x")) { wrong = true; return say("PROBLEM: USDC or Circle's contract is missing on Base"); }
    say("Base connection, USDC and Circle's contract are right");
  }),
]);
if (wrong) process.exit(1);
