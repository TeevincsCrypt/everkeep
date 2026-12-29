"use client";
import { createPublicClient, createWalletClient, custom, type EIP1193Provider, getAddress, http, numberToHex } from "viem";
import { BASE, DOMAIN, erc20Abi, tokenMessengerAbi } from "./chains";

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

export const publicClient = createPublicClient({ chain: BASE.chain, transport: http(process.env.NEXT_PUBLIC_BASE_RPC_URL || undefined) });
const walletClient = (p: EIP1193Provider) => createWalletClient({ chain: BASE.chain, transport: custom(p) });

export async function requestAccount(p: EIP1193Provider) {
  const [a] = await p.request({ method: "eth_requestAccounts" });
  if (!a) throw new Error("No account was shared.");
  return getAddress(a);
}

export const signMessage = (p: EIP1193Provider, account: `0x${string}`, message: string) => walletClient(p).signMessage({ account, message });

export const onBase = async (p: EIP1193Provider) => Number(await p.request({ method: "eth_chainId" })) === BASE.chain.id;

export async function switchToBase(p: EIP1193Provider) {
  if (await onBase(p)) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(BASE.chain.id) }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await walletClient(p).addChain({ chain: BASE.chain });
  }
  if (!(await onBase(p))) throw new Error(`Switch your wallet to ${BASE.name} to continue.`);
}

export async function baseBalances(address: `0x${string}`) {
  const [usdc, eth] = await Promise.all([
    publicClient.readContract({ address: BASE.usdc, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
    publicClient.getBalance({ address }),
  ]);
  return { usdc, eth };
}

export type BurnArgs = { amount: string; mintRecipient: `0x${string}`; maxFee: string; minFinality: number };

export async function ensureAllowance(p: EIP1193Provider, account: `0x${string}`, amount: bigint) {
  const allowance = await publicClient.readContract({ address: BASE.usdc, abi: erc20Abi, functionName: "allowance", args: [account, BASE.tokenMessenger] });
  if (allowance >= amount) return;
  // Approve this amount only, never unlimited.
  const hash = await walletClient(p).writeContract({ account, address: BASE.usdc, abi: erc20Abi, functionName: "approve", args: [BASE.tokenMessenger, amount] });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The approval didn't go through on Base.");
}

export async function sendBurn(p: EIP1193Provider, account: `0x${string}`, b: BurnArgs) {
  const { request } = await publicClient.simulateContract({
    account, address: BASE.tokenMessenger, abi: tokenMessengerAbi, functionName: "depositForBurn",
    args: [BigInt(b.amount), DOMAIN.solana, b.mintRecipient, BASE.usdc, `0x${"0".repeat(64)}`, BigInt(b.maxFee), b.minFinality],
  });
  return walletClient(p).writeContract(request);
}
