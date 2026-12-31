import { z } from "zod";
import { parseUsd } from "@/lib/money";
import { body, rateLimit, UserError, userRoute } from "@/server/http";
import { createSend } from "@/server/sends";

const schema = z.object({ to: z.string().trim().min(1).max(100), amount: z.string(), source: z.enum(["wallet", "spending", "investment", "change"]), key: z.uuid() });

export const POST = userRoute(async ({ req, userId }) => {
  await rateLimit(`send:${userId}`, 20, 300);
  const p = await body(req, schema);
  const amount = parseUsd(p.amount);
  if (!amount) throw new UserError("Enter an amount like 50.");
  return createSend(userId, { ...p, amount });
});
