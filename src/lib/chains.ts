/**
 * Public network configuration, safe for the browser.
 * Addresses are taken from Circle's own SDK (@circle-fin/provider-cctp-v2 chain definitions).
 */
import { type Chain, getAddress } from "viem";
import { arbitrum, arbitrumSepolia, avalanche, avalancheFuji, base, baseSepolia, mainnet, optimism, optimismSepolia, polygon, polygonAmoy, sepolia } from "viem/chains";
import config from "./networks.json";

export const isMainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta";

const viemChains = isMainnet
  ? { base, ethereum: mainnet, arbitrum, optimism, polygon, avalanche }
  : { base: baseSepolia, ethereum: sepolia, arbitrum: arbitrumSepolia, optimism: optimismSepolia, polygon: polygonAmoy, avalanche: avalancheFuji };
export type NetworkKey = keyof typeof viemChains;
export type Network = { key: NetworkKey; domain: number; name: string; usdc: `0x${string}`; explorer: string; rpc: string[]; chain: Chain; coin: string };

/** Networks USDC can arrive from. Circle's transfer contract has the same address on all of them. */
export const NETWORKS = config.networks.map((n) => {
  const key = n.key as NetworkKey, { chainId, usdc, ...rest } = isMainnet ? n.mainnet : n.testnet, chain: Chain = viemChains[key];
  if (chain.id !== chainId) throw new Error(`networks.json: wrong chain id for ${key}`);
  return { ...rest, key, domain: n.domain, usdc: getAddress(usdc), chain, coin: chain.nativeCurrency.symbol } satisfies Network;
}) as Network[];
export const networkKeys = NETWORKS.map((n) => n.key) as [NetworkKey, ...NetworkKey[]];
export const network = (key: string): Network => {
  const n = NETWORKS.find((x) => x.key === key);
  if (!n) throw new Error(`Unknown network ${key}`);
  return n;
};
export const tokenMessenger = getAddress(isMainnet ? config.tokenMessenger.mainnet : config.tokenMessenger.testnet);

export const SOLANA = {
  name: isMainnet ? "Solana" : "Solana Devnet",
  usdcMint: isMainnet ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" : "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  tokenMessengerProgram: "CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe",
  messageTransmitterProgram: "CCTPV2Sm4AdWt5296sk4P66VBZ7bEhcARwFaaS9YPbeC",
  /** Circle-maintained lookup table; without it the mint exceeds the transaction size limit. */
  cctpLookupTable: isMainnet ? "qj4EYgsGpnRdt9rvQW3wWZR8JVaKPg9rG9EB8DNgfz8" : "29VCJ73d5aR5dE6oxaUkipntw1tFzDDKNLqrXE2ujWHW",
};

/** Everkeep pays to deliver each transfer, so real ones start a little higher. */
export const MIN_TRANSFER = isMainnet ? 5_000_000n : 1_000_000n;

/** The same app on the other network, when it has an address. */
export const otherSite = (isMainnet ? process.env.NEXT_PUBLIC_DEMO_URL : process.env.NEXT_PUBLIC_LIVE_URL) || null;

export const SOLANA_DOMAIN = 5;
export const IRIS = isMainnet ? "https://iris-api.circle.com" : "https://iris-api-sandbox.circle.com";

export const solanaTxUrl = (sig: string) => `https://solscan.io/tx/${sig}${isMainnet ? "" : "?cluster=devnet"}`;
export const sourceTxUrl = (key: string, hash: string) => `${network(key).explorer}/tx/${hash}`;

export const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

export const tokenMessengerAbi = [
  {
    type: "function", name: "depositForBurn", stateMutability: "nonpayable", outputs: [],
    inputs: [
      { name: "amount", type: "uint256" }, { name: "destinationDomain", type: "uint32" },
      { name: "mintRecipient", type: "bytes32" }, { name: "burnToken", type: "address" },
      { name: "destinationCaller", type: "bytes32" }, { name: "maxFee", type: "uint256" },
      { name: "minFinalityThreshold", type: "uint32" },
    ],
  },
  {
    type: "event", name: "DepositForBurn",
    inputs: [
      { name: "burnToken", type: "address", indexed: true }, { name: "amount", type: "uint256", indexed: false },
      { name: "depositor", type: "address", indexed: true }, { name: "mintRecipient", type: "bytes32", indexed: false },
      { name: "destinationDomain", type: "uint32", indexed: false }, { name: "destinationTokenMessenger", type: "bytes32", indexed: false },
      { name: "destinationCaller", type: "bytes32", indexed: false }, { name: "maxFee", type: "uint256", indexed: false },
      { name: "minFinalityThreshold", type: "uint32", indexed: true }, { name: "hookData", type: "bytes", indexed: false },
    ],
  },
] as const;
