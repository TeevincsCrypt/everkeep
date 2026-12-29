import { z } from "zod";
import { parseUsd } from "@/lib/money";
import { allocate } from "@/server/allocation";
import { body, UserError, userRoute } from "@/server/http";

const schema = z.object({ bucket: z.enum(["spending", "investment"]), direction: z.enum(["in", "out"]), amount: z.string(), key: z.uuid() });

export const POST = userRoute(async ({ req, userId }) => {
  const p = await body(req, schema);
  const amount = parseUsd(p.amount);
  if (!amount) throw new UserError("Enter an amount above zero.");
  await allocate(userId, { ...p, amount });
  return { ok: true };
});
