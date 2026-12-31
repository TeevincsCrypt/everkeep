import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isMainnet } from "@/lib/chains";
import { NotConfigured, required } from "./env";

const BASE_URL = "https://vibed.cards/api/v1";

/** Sandbox keys pair with the test network and live keys with mainnet, so fake cards never meet real money. */
export function vibedMode(): "test" | "live" {
  const key = required("VIBED_API_KEY");
  if (key.startsWith("vbd_test_") && !isMainnet) return "test";
  if (key.startsWith("vbd_live_") && isMainnet) return "live";
  throw new NotConfigured("VIBED_API_KEY (use vbd_test_ on devnet and vbd_live_ on mainnet)");
}

export const cardsReady = () => { try { return !!vibedMode(); } catch { return false; } };

export class VibedError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(`Vibed ${status} ${code}: ${message}`);
  }
  /** The API states these were refused and nothing was charged. */
  get refused() { return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429; }
}

async function call<T extends z.ZodType>(schema: T, path: string, init: { method?: "POST"; body?: unknown; key?: string } = {}): Promise<z.infer<T>> {
  vibedMode();
  const post = init.method === "POST";
  if (post && !init.key) throw new Error("Every Vibed POST needs an idempotency key");
  const res = await fetch(BASE_URL + path, {
    method: init.method ?? "GET", cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${required("VIBED_API_KEY")}`, ...(post && { "Content-Type": "application/json", "Idempotency-Key": init.key! }) },
    body: post ? JSON.stringify(init.body ?? {}) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? data;
    throw new VibedError(res.status, typeof e === "string" ? e : (e?.code ?? "UNKNOWN"), e?.message ?? data?.message ?? "");
  }
  return schema.parse(data);
}

const pricing = z.object({ card_issue_usd: z.number(), topup_fee_percent: z.number(), topup_fixed_fee_usd: z.number(), topup_min_usd: z.number() });
const payment = z.object({
  id: z.string(), status: z.string(), card_id: z.string().nullish(), amount_usd: z.number(), pay_amount: z.number(), fee_usd: z.number().nullish(),
  pay_currency: z.string().nullish(), pay_network: z.string().nullish(), pay_address: z.string().nullish(), expires_at: z.string().nullish(), error: z.unknown().optional(),
});
const card = z.object({
  id: z.string(), status: z.string(), last4: z.string().nullish(), balance_usd: z.number().nullish(), frozen: z.boolean().nullish(),
  activation_pending: z.boolean().nullish(), client_ref: z.string().nullish(), wallet_method: z.string().nullish(),
});
const details = z.object({
  name: z.string().nullish(), number: z.string().nullish(), cvv: z.string().nullish(), expiry: z.string().nullish(), billing_address: z.unknown().optional(), details_url: z.string().nullish(),
});
const transaction = z.object({
  id: z.coerce.string(), type: z.string().optional().catch(undefined), description: z.string().nullish(), amount_usd: z.number().nullish(),
  status: z.string().nullish(), decline_reason: z.string().nullish(), date: z.string().nullish(),
});
const codes = z.object({ codes: z.array(z.object({ code: z.string(), kind: z.string().nullish(), received_at: z.string().nullish() })) });
const any = z.unknown();
const seg = encodeURIComponent;

export type VibedPayment = z.infer<typeof payment>;
export const vibed = {
  pricing: () => call(pricing, "/pricing"),
  balance: () => call(z.object({ balance_usd: z.number() }), "/balance"),
  createPayment: (body: { type: "card" | "topup"; amount_usd: number; client_ref: string; phone?: string; card_id?: string }, key: string) => call(payment, "/payments", { method: "POST", body, key }),
  payment: (id: string) => call(payment, `/payments/${seg(id)}`),
  card: (id: string) => call(card, `/cards/${seg(id)}`),
  reveal: (id: string) => call(details, `/cards/${seg(id)}?reveal=true`),
  transactions: (id: string) => call(z.object({ data: z.array(transaction) }), `/cards/${seg(id)}/transactions`),
  codes: (id: string) => call(codes, `/cards/${seg(id)}/codes`),
  freeze: (id: string, on: boolean, key: string) => call(any, `/cards/${seg(id)}/${on ? "freeze" : "unfreeze"}`, { method: "POST", key }),
  walletLink: (id: string, key: string) => call(z.object({ status: z.string(), wallet_link: z.string().nullish() }), `/cards/${seg(id)}/wallet-code`, { method: "POST", key }),
  /** Sandbox-only endpoints. They 404 or do nothing with a live key, and callers check the mode first. */
  sandbox: {
    pay: (id: string, key: string) => call(any, `/sandbox/payments/${seg(id)}/pay`, { method: "POST", key }),
    activate: (id: string, key: string) => call(any, `/sandbox/cards/${seg(id)}/activate`, { method: "POST", key }),
    purchase: (id: string, body: { amount_usd: number; merchant: string; outcome: "approved" | "declined" }, key: string) => call(any, `/sandbox/cards/${seg(id)}/transactions`, { method: "POST", body, key }),
  },
};

/** X-Vibed-Signature is the hex HMAC-SHA256 of the raw body. */
export function validSignature(rawBody: Uint8Array, header: string | null, secret: string) {
  if (!header || !/^[0-9a-f]{64}$/i.test(header)) return false;
  return timingSafeEqual(createHmac("sha256", secret).update(rawBody).digest(), Buffer.from(header, "hex"));
}
