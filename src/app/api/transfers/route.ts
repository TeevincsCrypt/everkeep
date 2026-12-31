import { z } from "zod";
import { networkKeys } from "@/lib/chains";
import { parseUsd } from "@/lib/money";
import { body, rateLimit, UserError, userRoute } from "@/server/http";
import { createTransfer } from "@/server/transfers";

export const POST = userRoute(async ({ req, userId }) => {
  await rateLimit(`transfer:${userId}`, 10, 60);
  const p = await body(req, z.object({ amount: z.string(), from: z.enum(networkKeys) }));
  const amount = parseUsd(p.amount);
  if (amount === null) throw new UserError("Enter an amount like 25 or 25.50.");
  return createTransfer(userId, amount, p.from);
});
