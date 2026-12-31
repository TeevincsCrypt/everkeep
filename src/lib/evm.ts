"use client";
import { createPublicClient, createWalletClient, custom, type EIP1193Provider, fallback, getAddress, http, numberToHex } from "viem";
import { erc20Abi, type Network, SOLANA_DOMAIN, tokenMessenger, tokenMessengerAbi } from "./chains";

export type EvmWallet = { name: string; rdns: string; icon?: string; provider: EIP1193Provider };

/** Finds installed wallets with EIP-6963, MetaMask first. */
export function discoverWallets(onChange: (w: EvmWallet[]) => void) {
  const found = new Map<string, EvmWallet>();
  const emit = () => onChange([...found.values()].sort((a, b) => Number(b.rdns === "io.metamask") - Number(a.rdns === "io.metamask")));
  const listen = (e: Event) => {
    const { info, provider } = (e as CustomEvent).detail;
    found.set(info.rdns, { name: info.name, rdns: info.rdns, icon: info.icon, provider });
    emit();
  };
  window.addEventListener("eip6963:announceProvider", listen);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const legacy = setTimeout(() => {
    const p = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
    if (!found.size && p) found.set("injected", { name: "Browser wallet", rdns: "injected", provider: p });
    emit();
  }, 400);
  return () => {
    clearTimeout(legacy);
    window.removeEventListener("eip6963:announceProvider", listen);
  };
}

const reader = (n: Network) => createPublicClient({ chain: n.chain, transport: fallback([...(n.key === "base" && process.env.NEXT_PUBLIC_BASE_RPC_URL ? [process.env.NEXT_PUBLIC_BASE_RPC_URL] : []), ...n.rpc].map((u) => http(u))) });
const walletClient = (p: EIP1193Provider, n: Network) => createWalletClient({ chain: n.chain, transport: custom(p) });

export async function requestAccount(p: EIP1193Provider) {
  const [a] = await p.request({ method: "eth_requestAccounts" });
  if (!a) throw new Error("No account was shared.");
  return getAddress(a);
}

export const signMessage = (p: EIP1193Provider, account: `0x${string}`, message: string) => createWalletClient({ transport: custom(p) }).signMessage({ account, message });

const isOn = async (p: EIP1193Provider, n: Network) => Number(await p.request({ method: "eth_chainId" })) === n.chain.id;

export async function switchTo(p: EIP1193Provider, n: Network) {
  if (await isOn(p, n)) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(n.chain.id) }] });
  } catch (e) {
    const x = e as { code?: number; data?: { originalError?: { code?: number } } };
    if (x.code !== 4902 && x.data?.originalError?.code !== 4902) throw e;
    await walletClient(p, n).addChain({ chain: n.chain });
  }
  if (!(await isOn(p, n))) throw new Error(`Switch your wallet to ${n.name} to continue.`);
}

/** `gas` is the network's own coin, needed to pay for sending. */
export async function balancesOn(n: Network, address: `0x${string}`) {
  const c = reader(n);
  const [usdc, gas] = await Promise.all([c.readContract({ address: n.usdc, abi: erc20Abi, functionName: "balanceOf", args: [address] }), c.getBalance({ address })]);
  return { usdc, gas };
}

export type BurnArgs = { amount: string; mintRecipient: `0x${string}`; maxFee: string; minFinality: number };

export async function ensureAllowance(p: EIP1193Provider, n: Network, account: `0x${string}`, amount: bigint) {
  const c = reader(n);
  const allowed = () => c.readContract({ address: n.usdc, abi: erc20Abi, functionName: "allowance", args: [account, tokenMessenger] });
  if ((await allowed()) >= amount) return;
  // Approve this amount only, never unlimited.
  const hash = await walletClient(p, n).writeContract({ account, chain: n.chain, address: n.usdc, abi: erc20Abi, functionName: "approve", args: [tokenMessenger, amount] });
  const r = await c.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`The approval didn't go through on ${n.name}.`);
}

export async function sendBurn(p: EIP1193Provider, n: Network, account: `0x${string}`, b: BurnArgs) {
  const { request } = await reader(n).simulateContract({
    account, address: tokenMessenger, abi: tokenMessengerAbi, functionName: "depositForBurn",
    args: [BigInt(b.amount), SOLANA_DOMAIN, b.mintRecipient, n.usdc, `0x${"0".repeat(64)}`, BigInt(b.maxFee), b.minFinality],
  });
  return walletClient(p, n).writeContract(request);
}
