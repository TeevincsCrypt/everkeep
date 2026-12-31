import { z } from "zod";
import { body, rateLimit, userRoute, uuid } from "@/server/http";
import { buildSend, submitSend } from "@/server/sends";

export const maxDuration = 60;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("build") }), z.object({ action: z.literal("submit"), transaction: z.string().max(4000) }),
]);

export const POST = userRoute(async ({ req, userId, params }) => {
  await rateLimit(`send-step:${userId}`, 40, 60);
  const id = uuid(params.id);
  const p = await body(req, schema);
  if (p.action === "build") return buildSend(userId, id);
  // Everkeep pays the network fee, so cap how many one person can send in a day.
  await rateLimit(`send-day:${userId}`, 50, 86_400);
  return submitSend(userId, id, p.transaction);
});
