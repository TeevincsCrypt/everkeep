import { z } from "zod";
import { buildCardPayment, settleCardPayment, simulateCardPayment, submitCardPayment } from "@/server/cards";
import { body, rateLimit, userRoute, uuid } from "@/server/http";

export const maxDuration = 60;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("build") }), z.object({ action: z.literal("submit"), transaction: z.string().max(4000) }),
  z.object({ action: z.literal("simulate") }), z.object({ action: z.literal("refresh") }),
]);

export const POST = userRoute(async ({ req, userId, params }) => {
  await rateLimit(`cardpay-step:${userId}`, 40, 60);
  const id = uuid(params.id);
  const p = await body(req, schema);
  if (p.action === "build") return buildCardPayment(userId, id);
  if (p.action === "submit") await submitCardPayment(userId, id, p.transaction);
  if (p.action === "simulate") await simulateCardPayment(userId, id);
  if (p.action === "refresh") {
    const { db } = await import("@/server/db");
    const [own] = await db()`select 1 from card_payments where id = ${id} and user_id = ${userId}`;
    if (own) await settleCardPayment(id);
  }
  return { ok: true };
});
