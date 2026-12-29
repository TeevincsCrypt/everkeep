import { z } from "zod";
import { body, rateLimit, userRoute, uuid } from "@/server/http";
import { submitInvestment } from "@/server/investments";

export const maxDuration = 60;

export const POST = userRoute(async ({ req, userId, params }) => {
  await rateLimit(`invest-submit:${userId}`, 15, 60);
  const p = await body(req, z.object({ transaction: z.string().max(4000), eligible: z.literal(true) }));
  await submitInvestment(userId, uuid(params.id), p.transaction);
  return { ok: true };
});
