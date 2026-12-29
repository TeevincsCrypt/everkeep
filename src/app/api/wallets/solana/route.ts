import { ed25519 } from "@noble/curves/ed25519.js";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { db } from "@/server/db";
import { body, rateLimit, UserError, userRoute } from "@/server/http";
import { authMessage, consumeNonce } from "@/server/session";

const schema = z.object({
  address: z.string().min(32).max(44), nonce: z.string().regex(/^[0-9a-f]{32}$/),
  signature: z.string().regex(/^[0-9a-f]{128}$/), walletType: z.enum(["everkeep", "external"]),
});

export const POST = userRoute(async ({ req, userId }) => {
  await rateLimit(`link:${userId}`, 10, 60);
  const p = await body(req, schema);
  if (!(await consumeNonce("link_solana", `${userId}:${p.address}`, p.nonce))) throw new UserError("That request expired. Please try again.", 401);
  const message = new TextEncoder().encode(authMessage("link_solana", p.address, p.nonce));
  if (!ed25519.verify(Buffer.from(p.signature, "hex"), message, new PublicKey(p.address).toBytes())) throw new UserError("We couldn't verify that signature.", 401);
  const [existing] = await db()`select address from wallets where user_id = ${userId} and chain = 'solana'`;
  if (existing?.address === p.address) return { ok: true };
  if (existing) throw new UserError("Your account already has a Solana wallet.", 409);
  const rows = await db()`insert into wallets (user_id, chain, wallet_type, address)
    values (${userId}, 'solana', ${p.walletType}, ${p.address}) on conflict do nothing returning id`;
  if (!rows.length) throw new UserError("That Solana wallet is linked to another Everkeep account.", 409);
  return { ok: true };
});
