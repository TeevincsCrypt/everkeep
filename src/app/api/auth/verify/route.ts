import { getAddress, isAddress, verifyMessage } from "viem";
import { z } from "zod";
import { network } from "@/lib/chains";
import { evmClient } from "@/server/cctp";
import { db } from "@/server/db";
import { body, clientIp, publicRoute, rateLimit, UserError } from "@/server/http";
import { authMessage, consumeNonce, startSession } from "@/server/session";

const hex = z.custom<`0x${string}`>((s) => typeof s === "string" && /^0x[0-9a-f]+$/i.test(s) && s.length < 10_000);
const schema = z.object({ address: z.string().refine((s) => isAddress(s)), nonce: z.string().regex(/^[0-9a-f]{32}$/), signature: hex });

export const POST = publicRoute(async (req) => {
  await rateLimit(`verify:${clientIp(req)}`, 20, 60);
  const input = await body(req, schema);
  const address = getAddress(input.address);
  if (!(await consumeNonce("signin", address, input.nonce))) throw new UserError("That sign-in request expired. Please try again.", 401);
  const signed = { address, message: authMessage("signin", address, input.nonce), signature: input.signature };
  const ok = (await verifyMessage(signed).catch(() => false))
    // Smart-contract wallets need an on-chain check.
    || (await evmClient(network("base")).verifyMessage(signed).catch(() => false));
  if (!ok) throw new UserError("We couldn't verify that signature.", 401);

  const userId = await db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`signin:${address}`}))`;
    const [w] = await tx`select user_id from wallets where chain = 'base' and address = ${address}`;
    if (w) return w.user_id as string;
    const [u] = await tx`insert into users default values returning id`;
    await tx`insert into wallets (user_id, chain, wallet_type, address) values (${u.id}, 'base', 'external', ${address})`;
    await tx`insert into investment_preferences (user_id) values (${u.id})`;
    return u.id as string;
  });
  await startSession(userId);
  return { ok: true };
});
