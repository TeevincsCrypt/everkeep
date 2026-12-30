import "server-only";
import { createPublicClient, getAddress, http, parseEventLogs } from "viem";
import { z } from "zod";
import { BASE, DOMAIN, IRIS, tokenMessengerAbi } from "@/lib/chains";

export const baseClient = () => createPublicClient({ chain: BASE.chain, transport: http(process.env.BASE_RPC_URL || undefined) });

const feeTiers = z.array(z.object({ finalityThreshold: z.number(), minimumFee: z.coerce.number().nonnegative() }));

/** Circle's current fee for Base → Solana. Fast (~seconds) when offered, otherwise standard finality. */
export async function transferTerms(amount: bigint) {
  const res = await fetch(`${IRIS}/v2/burn/USDC/fees/${DOMAIN.base}/${DOMAIN.solana}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Circle fee API returned ${res.status}`);
  return selectTerms(amount, feeTiers.parse(await res.json()));
}

export function selectTerms(amount: bigint, tiers: z.infer<typeof feeTiers>) {
  const tier = tiers.find((t) => t.finalityThreshold <= 1000) ?? tiers.find((t) => t.finalityThreshold >= 2000);
  if (!tier) throw new Error("Circle returned no transfer options");
  // minimumFee is in basis points and may be fractional: scale to 1/100 bp and round up.
  const scaled = BigInt(Math.ceil(Number((tier.minimumFee * 100).toFixed(6))));
  const fee = (amount * scaled + 999_999n) / 1_000_000n;
  // Small headroom so a fee change between quote and burn doesn't strand the transfer on the slow path.
  return { fast: tier.finalityThreshold <= 1000, minFinality: tier.finalityThreshold <= 1000 ? 1000 : 2000, fee, maxFee: (fee * 12n + 9n) / 10n };
}

export type BurnCheck = { state: "pending" } | { state: "invalid"; reason: string } | { state: "ok"; amount: bigint };

/** Confirms on Base that this hash really is this user's burn, to this user's Solana account. */
export async function checkBurn(hash: `0x${string}`, expect: { from: string; tokenAccountHex: `0x${string}`; amount: bigint }): Promise<BurnCheck> {
  const client = baseClient();
  const receipt = await client.getTransactionReceipt({ hash }).catch((e) => {
    if (e?.name === "TransactionReceiptNotFoundError") return null;
    throw e;
  });
  if (!receipt) return { state: "pending" };
  if (receipt.status !== "success") return { state: "invalid", reason: "The transaction on Base failed, so your USDC didn't leave your wallet." };
  const logs = parseEventLogs({ abi: tokenMessengerAbi, eventName: "DepositForBurn", logs: receipt.logs })
    .filter((l) => getAddress(l.address) === getAddress(BASE.tokenMessenger));
  const ok = logs.length === 1 && logs[0].args;
  if (!ok || getAddress(ok.depositor) !== getAddress(expect.from) || ok.mintRecipient.toLowerCase() !== expect.tokenAccountHex.toLowerCase()
    || ok.destinationDomain !== DOMAIN.solana || getAddress(ok.burnToken) !== getAddress(BASE.usdc) || ok.amount !== expect.amount)
    return { state: "invalid", reason: "That transaction doesn't match this transfer." };
  return { state: "ok", amount: ok.amount };
}

const messages = z.object({
  messages: z.array(z.object({ message: z.string().nullish(), attestation: z.string().nullish(), status: z.string(), delayReason: z.string().nullish() })),
});

export async function fetchAttestation(burnTx: string) {
  const res = await fetch(`${IRIS}/v2/messages/${DOMAIN.base}?transactionHash=${burnTx}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Circle attestation API returned ${res.status}`);
  const m = messages.parse(await res.json()).messages[0];
  // Both fields are null or a placeholder until Circle has finished verifying.
  if (!m?.message || !m.attestation || m.status !== "complete" || !/^0x[0-9a-f]+$/i.test(m.attestation) || !/^0x[0-9a-f]+$/i.test(m.message)) return null;
  return { message: Buffer.from(m.message.slice(2), "hex"), attestation: Buffer.from(m.attestation.slice(2), "hex") };
}
