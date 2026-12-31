/** Vibed Terminal API client. The key is a publishable one, made for browsers. */
export const TERMINAL_URL = "https://vibed.cards/api/v1/terminal";
export const TERMINAL_KEY = process.env.NEXT_PUBLIC_VIBED_TERMINAL_KEY || "pk_term_2dc8d974bcce9fb018b4eead1f072e2e";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

type Num = number | null | undefined;
export type Token = {
  mint: string; symbol: string; name?: string | null; logo?: string | null; decimals: number; price?: Num; change24h?: Num; mcap?: Num; fdv?: Num;
  liquidity?: Num; volume24h?: Num; holders?: Num; supply?: Num; createdAt?: string | null; listedAt?: string | null; trendingRank?: Num; stock?: boolean;
  mintRevoked?: boolean | null; freezeRevoked?: boolean | null; verifiedByJupiter?: boolean | null;
};
export type Candle = { t: number; o: number; h: number; l: number; c: number; v?: Num };
export type Trade = { id: string; side: "buy" | "sell"; usd?: Num; amount?: Num; price?: Num; wallet?: string | null; tx?: string | null; at: string };
export type Holder = { wallet: string; amount?: Num; pct?: Num };
export type Quote = { amountIn?: string; amountOut: string; minAmountOut?: string; feeOut?: string; route?: string[] };
export type Order = { wallet: string; mint: string } & ({ side: "buy"; usd: number } | { side: "sell"; amount: string });
export type Brand = { name: string; logo_url: string | null; accent_color: string; fee_percent: number | null; show_powered_by: boolean };
export const timeframes = ["1m", "5m", "15m", "1h", "4h", "1D"] as const;
export type Timeframe = (typeof timeframes)[number];

/** `status` 0 means we never got an answer. */
export class TerminalError extends Error {
  constructor(message: string, public status: number, public code = "") { super(message); }
}

export async function terminal<T>(path: string, init: { body?: unknown; signal?: AbortSignal; timeout?: number } = {}): Promise<T> {
  const timeout = AbortSignal.timeout(init.timeout ?? 30_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response, data;
  try {
    res = await fetch(TERMINAL_URL + path, {
      method: init.body ? "POST" : "GET", signal,
      headers: { "x-vibed-key": TERMINAL_KEY, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new TerminalError("We couldn't reach the market. Check your connection and try again.", 0);
  }
  if (!res.ok || !data) throw new TerminalError(data?.error?.message ?? "Something went wrong. Please try again.", res.status, data?.error?.code);
  return data as T;
}

/** Black or white, whichever reads better on the brand colour. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#06130e" : "#ffffff";
}
export const cleanAccent = (c: unknown) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#8fe6ca");

// ── Display ──────────────────────────────────────────────────────────
const NONE = "–";
export function price(n: Num, sign = "$") {
  if (n == null || !Number.isFinite(n)) return NONE;
  if (n === 0) return `${sign}0`;
  const a = Math.abs(n);
  const digits = a >= 1000 ? 2 : a >= 1 ? 3 : Math.min(18, 3 - Math.floor(Math.log10(a)));
  return sign + n.toLocaleString("en-US", { minimumFractionDigits: a >= 1 ? 2 : 0, maximumFractionDigits: digits });
}
export const compact = (n: Num, sign = "") => (n == null || !Number.isFinite(n) ? NONE : sign + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: Math.abs(n) < 1000 ? 2 : 1 }).format(n));
export const percent = (n: Num) => (n == null || !Number.isFinite(n) ? NONE : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n) >= 1000 ? compact(Math.abs(n)) : Math.abs(n).toFixed(2)}%`);
export const changeColor = (n: Num) => (n == null || n === 0 ? "text-fog" : n > 0 ? "text-up" : "text-down");
export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return NONE;
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

// ── Amounts: whole base units, never floats ──────────────────────────
/** "1.5" with 6 decimals → 1500000n. Null when it isn't a plain amount that fits. */
export function toBase(text: string, decimals: number): bigint | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2]) || (m[2]?.length ?? 0) > decimals) return null;
  return BigInt((m[1] || "0") + (m[2] ?? "").padEnd(decimals, "0"));
}
export function fromBase(v: bigint, decimals: number) {
  const s = v.toString().padStart(decimals + 1, "0"), cut = s.length - decimals, frac = s.slice(cut).replace(/0+$/, "");
  return s.slice(0, cut) + (frac ? `.${frac}` : "");
}
/** For reading, not arithmetic. */
export function showBase(v: bigint, decimals: number) {
  const n = Number(fromBase(v, decimals));
  return n >= 1e6 ? compact(n) : n.toLocaleString("en-US", n >= 1 || n === 0 ? { maximumFractionDigits: 4 } : { maximumSignificantDigits: 4 });
}

/** True when a freshly built trade guarantees at least 1% less than the one the person agreed to. */
export function gotWorse(agreed: Quote, built: Quote) {
  const floor = (q: Quote) => BigInt(q.minAmountOut ?? q.amountOut);
  return floor(built) * 100n < floor(agreed) * 99n;
}
