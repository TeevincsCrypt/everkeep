/**
 * Stands in when Vibed's market feeds are down: charts and trades from GeckoTerminal's public API,
 * holders read from Solana. Real data from another source, always labelled as such on screen.
 */
import type { Candle, Holder, Timeframe, Trade } from "./terminal";

export type Source = { name: string; url: string };
type Fetcher = (url: string, signal: AbortSignal) => Promise<unknown>;
const GECKO = "https://api.geckoterminal.com/api/v2/networks/solana";
const spans: Record<Timeframe, [string, number]> = { "1m": ["minute", 1], "5m": ["minute", 5], "15m": ["minute", 15], "1h": ["hour", 1], "4h": ["hour", 4], "1D": ["day", 1] };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const recent = new Map<string, { at: number; data: unknown }>();
let line: Promise<unknown> = Promise.resolve();

/** GeckoTerminal's free limit dislikes bursts: one request at a time, spaced out, and answers reused for a short while. */
const fetchJson: Fetcher = (url, signal) => {
  const kept = recent.get(url);
  if (kept && Date.now() - kept.at < 25_000) return Promise.resolve(kept.data);
  const outside = url.startsWith("https://");
  const run = async () => {
    for (let tries = 1; ; tries++) {
      signal.throwIfAborted();
      const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), headers: { accept: "application/json" } });
      if (outside) await pause(res.status === 429 ? 6000 * tries : 700);
      if (res.status === 429 && tries < 4) continue;
      if (!res.ok) throw new Error(`Backup source answered ${res.status}`);
      const data = await res.json();
      if (recent.size > 60) recent.clear();
      recent.set(url, { at: Date.now(), data });
      return data;
    }
  };
  if (!outside) return run();
  const mine = line.then(run);
  line = mine.catch(() => {});
  return mine;
};
const num = (v: unknown) => { const n = v == null || v === "" ? NaN : Number(v); return Number.isFinite(n) ? n : null; };

type Pool = { address: string; side: "base" | "quote" };
const pools = new Map<string, Pool>();
/** The token's busiest market, which GeckoTerminal lists first. */
async function poolOf(mint: string, signal: AbortSignal, get: Fetcher) {
  const known = pools.get(mint);
  if (known) return known;
  const { data } = (await get(`${GECKO}/tokens/${mint}/pools?page=1`, signal)) as { data: { attributes: { address: string }; relationships: { base_token: { data: { id: string } } } }[] };
  if (!data?.length) throw new Error("No market found for this token.");
  const pool: Pool = { address: data[0].attributes.address, side: data[0].relationships.base_token.data.id === `solana_${mint}` ? "base" : "quote" };
  pools.set(mint, pool);
  return pool;
}
const credit = (p: Pool): Source => ({ name: "GeckoTerminal", url: `https://www.geckoterminal.com/solana/pools/${p.address}` });

export async function backupCandles(mint: string, tf: Timeframe, signal: AbortSignal, get = fetchJson): Promise<{ candles: Candle[]; source: Source }> {
  const pool = await poolOf(mint, signal, get), [span, size] = spans[tf];
  const r = (await get(`${GECKO}/pools/${pool.address}/ohlcv/${span}?aggregate=${size}&limit=300&currency=usd&token=${pool.side}`, signal)) as { data: { attributes: { ohlcv_list: number[][] } } };
  const candles = r.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v })).sort((a, b) => a.t - b.t);
  return { candles, source: credit(pool) };
}

export async function backupTrades(mint: string, signal: AbortSignal, get = fetchJson): Promise<{ trades: Trade[]; source: Source }> {
  const pool = await poolOf(mint, signal, get);
  const r = (await get(`${GECKO}/pools/${pool.address}/trades`, signal)) as { data: { id: string; attributes: Record<string, string> }[] };
  // Read from the token's own side, whichever way round the market is listed.
  const trades = r.data.slice(0, 100).flatMap(({ id, attributes: a }): Trade[] => {
    const bought = a.to_token_address === mint;
    if (!bought && a.from_token_address !== mint) return [];
    return [{ id, side: bought ? "buy" : "sell", usd: num(a.volume_in_usd), amount: num(bought ? a.to_token_amount : a.from_token_amount), price: num(bought ? a.price_to_in_usd : a.price_from_in_usd), wallet: a.tx_from_address, tx: a.tx_hash, at: a.block_timestamp }];
  });
  return { trades, source: credit(pool) };
}

export const backupHolders = async (mint: string, signal: AbortSignal, get = fetchJson) =>
  ({ ...((await get(`/api/trade/holders?mint=${mint}`, signal)) as { holders: Holder[] }), source: { name: "Solana", url: `https://solscan.io/token/${mint}#holders` } as Source });

/** Picks the stand-in for a Vibed path, or null when there isn't one. */
export function backupFor(path: string, signal: AbortSignal) {
  const m = /^\/tokens\/([1-9A-HJ-NP-Za-km-z]{32,44})\/(candles|trades|holders)(?:\?tf=(\w+))?$/.exec(path);
  if (!m) return null;
  return m[2] === "candles" ? backupCandles(m[1], m[3] as Timeframe, signal) : m[2] === "trades" ? backupTrades(m[1], signal) : backupHolders(m[1], signal);
}
