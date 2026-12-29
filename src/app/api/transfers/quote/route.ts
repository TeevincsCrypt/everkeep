import { parseUsd } from "@/lib/money";
import { rateLimit, UserError, userRoute } from "@/server/http";
import { quoteTransfer } from "@/server/transfers";

export const GET = userRoute(async ({ req, userId }) => {
  await rateLimit(`quote:${userId}`, 60, 60);
  const amount = parseUsd(new URL(req.url).searchParams.get("amount") ?? "");
  if (amount === null) throw new UserError("Enter an amount like 25 or 25.50.");
  return quoteTransfer(userId, amount);
});
