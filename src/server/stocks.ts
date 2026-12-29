import "server-only";
import { z } from "zod";
import { isMainnet } from "@/lib/chains";
import { NotConfigured, required } from "./env";

export type StockAsset = { ticker: string; symbol: string; name: string; mint: string; price: number | null; change24h: number | null; liquidity: number; logo: string | null };
export type BuiltTrade = { transaction: string; fingerprint: string; minOut: bigint | null; out: bigint; fee: bigint | null };

/** Everything Everkeep needs from a tokenized-stock venue. Add a provider by implementing this. */
export interface StockProvider {
  id: string;
  assets(): Promise<StockAsset[]>;
  buildBuy(wallet: string, mint: string, usdc: bigint): Promise<BuiltTrade>;
  submit(p: { wallet: string; mint: string; signedTransaction: string; fingerprint: string }): Promise<void>;
}

const num = z.number().nullish();
const token = z.object({ mint: z.string(), symbol: z.string(), name: z.string().nullish(), logo: z.string().nullish(), price: num, change24h: num, liquidity: num, stock: z.boolean().nullish() });
const quote = z.object({ amountOut: z.string().regex(/^\d+$/), minAmountOut: z.string().regex(/^\d+$/).nullish(), feeOut: z.string().regex(/^\d+$/).nullish() });

/** AAPLx and AAPLon are both Apple, from different issuers. */
export const tickerOf = (symbol: string) => symbol.replace(/(x|on|X)$/, "").toUpperCase();

/** Vibed's white-label Terminal API: real Solana mainnet routes, signed by the user's own wallet. */
class VibedTerminal implements StockProvider {
  id = "vibed-terminal";
  private cache: { at: number; list: StockAsset[] } | null = null;
  private async call<T extends z.ZodType>(schema: T, path: string, payload?: unknown): Promise<z.infer<T>> {
    const res = await fetch(`https://vibed.cards/api/v1/terminal${path}`, {
      method: payload ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(45_000),
      headers: { "x-vibed-key": required("TOKENIZED_STOCK_API_KEY"), "Content-Type": "application/json" }, body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Vibed Terminal ${res.status}: ${data?.error?.code ?? ""} ${data?.error?.message ?? ""}`);
    return schema.parse(data);
  }
  async assets() {
    if (this.cache && Date.now() - this.cache.at < 60_000) return this.cache.list;
    const { tokens } = await this.call(z.object({ tokens: z.array(z.unknown()) }), "/tokens");
    const best = new Map<string, StockAsset>();
    for (const raw of tokens) {
      const p = token.safeParse(raw);
      if (!p.success || !p.data.stock) continue;
      const t = p.data;
      const a = { ticker: tickerOf(t.symbol), symbol: t.symbol, name: t.name ?? t.symbol, mint: t.mint, price: t.price ?? null, change24h: t.change24h ?? null, liquidity: t.liquidity ?? 0, logo: t.logo?.startsWith("https://") ? t.logo : null };
      if (!best.has(a.ticker) || best.get(a.ticker)!.liquidity < a.liquidity) best.set(a.ticker, a);
    }
    this.cache = { at: Date.now(), list: [...best.values()].sort((a, b) => b.liquidity - a.liquidity) };
    return this.cache.list;
  }
  async buildBuy(wallet: string, mint: string, usdc: bigint) {
    const r = await this.call(z.object({ transaction: z.string(), fingerprint: z.string(), quote }), "/build", { wallet, mint, side: "buy", usd: Number(usdc) / 1e6 });
    return { transaction: r.transaction, fingerprint: r.fingerprint, out: BigInt(r.quote.amountOut), minOut: r.quote.minAmountOut ? BigInt(r.quote.minAmountOut) : null, fee: r.quote.feeOut ? BigInt(r.quote.feeOut) : null };
  }
  async submit(p: { wallet: string; mint: string; signedTransaction: string; fingerprint: string }) {
    await this.call(z.unknown(), "/submit", { wallet: p.wallet, mint: p.mint, signed_transaction: p.signedTransaction, fingerprint: p.fingerprint });
  }
}

const providers: Record<string, StockProvider> = { vibed: new VibedTerminal() };
export function stockProvider(): StockProvider {
  if (!isMainnet) throw new NotConfigured("Tokenized stocks (they exist only on Solana mainnet)");
  required("TOKENIZED_STOCK_API_KEY");
  const p = providers[process.env.TOKENIZED_STOCK_PROVIDER || "vibed"];
  if (!p) throw new NotConfigured("TOKENIZED_STOCK_PROVIDER");
  return p;
}
