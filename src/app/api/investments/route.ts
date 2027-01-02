import { z } from "zod";
import { parseUsd } from "@/lib/money";
import { body, rateLimit, UserError, userRoute } from "@/server/http";
import { prepareInvestment } from "@/server/investments";

export const maxDuration = 60;

export const POST = userRoute(async ({ req, userId }) => {
  await rateLimit(`invest:${userId}`, 15, 60);
  const p = await body(req, z.object({ ticker: z.string().max(12), amount: z.string(), source: z.enum(["change", "investment"]), key: z.uuid() }));
  const amount = parseUsd(p.amount);
  if (!amount) throw new UserError("Enter an amount above zero.");
  return prepareInvestment(userId, { ...p, amount });
});
