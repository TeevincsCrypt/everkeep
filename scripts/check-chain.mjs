// Read-only checks before a production build. A connection to the wrong network stops the deploy; anything else is only reported.
import { readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const mainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta";
const genesis = mainnet ? "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" : "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const { tokenMessenger, networks } = JSON.parse(await readFile(new URL("../src/lib/networks.json", import.meta.url), "utf8"));
const side = mainnet ? "mainnet" : "testnet";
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
    const ok = (await rpc(solana, "getGenesisHash")) === genesis;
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
  ...networks.map(async (n) => {
    const { name, chainId, usdc, rpc: publicUrls } = n[side], custom = process.env[`${n.key.toUpperCase()}_RPC_URL`];
    // Every endpoint is tried, because the app falls back from one to the next.
    const results = await Promise.all([...(custom ? [custom] : []), ...publicUrls].map(async (url) => {
      try {
        const [id, ...code] = await Promise.all([rpc(url, "eth_chainId"), ...[usdc, tokenMessenger[side]].map((a) => rpc(url, "eth_getCode", [a, "latest"]))]);
        return Number(id) === chainId && code.every((c) => c.length > 2) ? "ok" : "wrong";
      } catch { return "down"; }
    }));
    wrong ||= results.includes("wrong");
    const ok = results.filter((r) => r === "ok").length;
    say(results.includes("wrong") ? `PROBLEM: a ${name} connection is on another network, or USDC or Circle's contract isn't there` : ok ? `${name} is right (${ok} of ${results.length} connections answered)` : `PROBLEM: no ${name} connection answered`);
  }),
]);
if (wrong) process.exit(1);
