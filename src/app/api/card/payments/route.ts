import { z } from "zod";
import { parseUsd } from "@/lib/money";
import { createCardPayment } from "@/server/cards";
import { body, rateLimit, UserError, userRoute } from "@/server/http";

const schema = z.discriminatedUnion("purpose", [
  z.object({ purpose: z.literal("card"), amount: z.string(), key: z.uuid(), phone: z.string().transform((s) => s.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/)) }),
  z.object({ purpose: z.literal("topup"), amount: z.string(), key: z.uuid(), cardId: z.uuid() }),
]);

export const POST = userRoute(async ({ req, userId }) => {
  await rateLimit(`cardpay:${userId}`, 10, 300);
  const p = await body(req, schema);
  const amount = parseUsd(p.amount);
  if (!amount) throw new UserError("Enter an amount like 50.");
  return { id: await createCardPayment(userId, { ...p, amount }) };
});
