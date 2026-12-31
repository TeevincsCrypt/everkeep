/**
 * Public network configuration, safe for the browser.
 * Addresses are taken from Circle's own SDK (@circle-fin/provider-cctp-v2 chain definitions).
 */
import { base, baseSepolia } from "viem/chains";

export const isMainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta";

export const BASE = isMainnet
  ? {
      chain: base, name: "Base", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      tokenMessenger: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d", explorer: "https://basescan.org",
    } as const
  : {
      chain: baseSepolia, name: "Base Sepolia", usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      tokenMessenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA", explorer: "https://sepolia.basescan.org",
    } as const;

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

export const DOMAIN = { base: 6, solana: 5 } as const;
export const IRIS = isMainnet ? "https://iris-api.circle.com" : "https://iris-api-sandbox.circle.com";

export const solanaTxUrl = (sig: string) => `https://solscan.io/tx/${sig}${isMainnet ? "" : "?cluster=devnet"}`;
export const baseTxUrl = (hash: string) => `${BASE.explorer}/tx/${hash}`;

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
