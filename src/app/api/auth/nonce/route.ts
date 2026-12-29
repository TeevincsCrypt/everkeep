import { getAddress, isAddress } from "viem";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { body, clientIp, publicRoute, rateLimit, UserError } from "@/server/http";
import { authMessage, issueNonce, sessionUserId } from "@/server/session";

const schema = z.object({ purpose: z.enum(["signin", "link_solana"]), address: z.string().max(64) });

export const POST = publicRoute(async (req) => {
  await rateLimit(`nonce:${clientIp(req)}`, 30, 60);
  const { purpose, address: raw } = await body(req, schema);
  let address: string, subject: string;
  if (purpose === "signin") {
    if (!isAddress(raw)) throw new UserError("That isn't a valid wallet address.");
    address = subject = getAddress(raw);
  } else {
    const userId = await sessionUserId();
    if (!userId) throw new UserError("Please sign in again.", 401);
    address = z.string().refine((s) => { try { return new PublicKey(s).toBase58() === s; } catch { return false; } }).parse(raw);
    subject = `${userId}:${address}`;
  }
  const nonce = await issueNonce(purpose, subject);
  return { nonce, message: authMessage(purpose, address, nonce) };
});
