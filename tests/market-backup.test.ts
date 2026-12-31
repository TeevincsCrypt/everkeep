import { expect, it } from "vitest";
import { backupCandles, backupTrades } from "@/lib/market-backup";

const signal = new AbortController().signal, usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const pool = (base: string) => ({ data: [{ attributes: { address: "Pool" }, relationships: { base_token: { data: { id: `solana_${base}` } } } }] });

it("puts candles oldest first and asks for the token's own side of the market", async () => {
  const asked: string[] = [];
  const get = async (url: string) => { asked.push(url); return url.includes("/pools?") ? pool(usdc) : { data: { attributes: { ohlcv_list: [[200, 2, 3, 1, 2, 9], [100, 1, 2, 1, 2, 5]] } } }; };
  const r = await backupCandles("MintA", "4h", signal, get);
  expect(r.candles.map((c) => c.t)).toEqual([100, 200]);
  expect(asked[1]).toMatch(/ohlcv\/hour\?aggregate=4&.*token=quote/);
  expect(r.source.name).toBe("GeckoTerminal");
});
it("reads buys and sells from the token's side and drops unrelated ones", async () => {
  const row = (from: string, to: string) => ({ id: from + to, attributes: { from_token_address: from, to_token_address: to, from_token_amount: "10", to_token_amount: "500", price_from_in_usd: "1", price_to_in_usd: "0.02", volume_in_usd: "10", tx_hash: "sig", tx_from_address: "w", block_timestamp: "2026-12-31T00:00:00Z" } });
  const get = async (url: string) => (url.includes("/pools?") ? pool("MintB") : { data: [row(usdc, "MintB"), row("MintB", usdc), row("X", "Y")] });
  const { trades } = await backupTrades("MintB", signal, get);
  expect(trades.map((t) => [t.side, t.amount, t.price])).toEqual([["buy", 500, 0.02], ["sell", 10, 1]]);
});
