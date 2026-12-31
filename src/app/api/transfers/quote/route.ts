import { z } from "zod";
import { networkKeys } from "@/lib/chains";
import { parseUsd } from "@/lib/money";
import { rateLimit, UserError, userRoute } from "@/server/http";
import { quoteTransfer } from "@/server/transfers";

export const GET = userRoute(async ({ req, userId }) => {
  await rateLimit(`quote:${userId}`, 60, 60);
  const q = new URL(req.url).searchParams;
  const amount = parseUsd(q.get("amount") ?? "");
  if (amount === null) throw new UserError("Enter an amount like 25 or 25.50.");
  return quoteTransfer(userId, amount, z.enum(networkKeys).parse(q.get("from")));
});
