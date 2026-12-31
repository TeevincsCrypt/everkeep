import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { isMainnet } from "@/lib/chains";
import type { Holder } from "@/lib/terminal";
import { clientIp, publicRoute, rateLimit, UserError } from "@/server/http";
import { connection } from "@/server/solana";

const address = z.string().refine((s) => { try { return new PublicKey(s).toBase58() === s; } catch { return false; } });
const recent = new Map<string, { at: number; holders: Holder[] }>();

/** The 20 largest accounts of a token, grouped by owner. Stands in when Vibed's holder list is down. */
export const GET = publicRoute(async (req) => {
  if (!isMainnet) throw new UserError("Trading runs on Solana's main network only.", 404);
  await rateLimit(`holders:${clientIp(req)}`, 30, 60);
  const mint = address.parse(new URL(req.url).searchParams.get("mint")), old = recent.get(mint);
  if (old && Date.now() - old.at < 120_000) return { holders: old.holders };
  const c = connection(), key = new PublicKey(mint);
  try {
    const [top, supply] = await Promise.all([c.getTokenLargestAccounts(key), c.getTokenSupply(key)]);
    const infos = (await c.getMultipleParsedAccounts(top.value.map((a) => a.address))).value;
    const byOwner = new Map<string, bigint>();
    top.value.forEach((a, i) => {
      const data = infos[i]?.data, owner = data && "parsed" in data ? (data.parsed.info.owner as string) : a.address.toBase58();
      if (a.amount !== "0") byOwner.set(owner, (byOwner.get(owner) ?? 0n) + BigInt(a.amount));
    });
    const total = BigInt(supply.value.amount), unit = 10 ** supply.value.decimals;
    // Display figures only.
    const holders = [...byOwner].sort((a, b) => (b[1] > a[1] ? 1 : -1)).map(([wallet, n]) => ({ wallet, amount: Number(n) / unit, pct: total ? Number((n * 1_000_000n) / total) / 10_000 : null }));
    if (recent.size > 200) recent.clear();
    recent.set(mint, { at: Date.now(), holders });
    return { holders };
  } catch (e) {
    console.error("holders", (e as Error).message);
    throw new UserError("We couldn't read this token's holders right now.", 502);
  }
});
