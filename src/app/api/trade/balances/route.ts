import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { isMainnet } from "@/lib/chains";
import { USDC_MINT } from "@/lib/terminal";
import { clientIp, publicRoute, rateLimit, UserError } from "@/server/http";
import { connection } from "@/server/solana";

const address = z.string().refine((s) => { try { return new PublicKey(s).toBase58() === s; } catch { return false; } });

/** Public on-chain balances for the terminal: SOL, USDC and one token. Works for both token programs. */
export const GET = publicRoute(async (req) => {
  if (!isMainnet) throw new UserError("Trading runs on Solana's main network only.", 404);
  await rateLimit(`balances:${clientIp(req)}`, 60, 60);
  const q = new URL(req.url).searchParams, owner = new PublicKey(address.parse(q.get("wallet"))), mint = address.parse(q.get("mint"));
  const c = connection();
  const held = async (m: string) => (await c.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(m) })).value
    .reduce((sum, a) => sum + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
  try {
    const [lamports, usdc, token] = await Promise.all([c.getBalance(owner), held(USDC_MINT), held(mint)]);
    return { lamports: BigInt(lamports), usdc, token };
  } catch (e) {
    console.error("balances", e);
    throw new UserError("We couldn't read this wallet's balances right now.", 502);
  }
});
