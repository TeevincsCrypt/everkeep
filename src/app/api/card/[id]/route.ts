import { z } from "zod";
import { parseUsd } from "@/lib/money";
import { cardCodes, revealCard, setFrozen, simulateActivation, simulatePurchase, walletLink } from "@/server/cards";
import { body, rateLimit, UserError, userRoute, uuid } from "@/server/http";

export const maxDuration = 60;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reveal") }), z.object({ action: z.literal("codes") }),
  z.object({ action: z.enum(["freeze", "unfreeze", "wallet", "simulate_activation"]), key: z.uuid() }),
  z.object({ action: z.literal("simulate_purchase"), key: z.uuid(), amount: z.string(), merchant: z.string().trim().min(1).max(40), outcome: z.enum(["approved", "declined"]) }),
]);

export const POST = userRoute(async ({ req, userId, params }) => {
  await rateLimit(`card:${userId}`, 30, 60);
  const id = uuid(params.id);
  const p = await body(req, schema);
  switch (p.action) {
    case "reveal":
      await rateLimit(`reveal:${userId}`, 10, 3600);
      return revealCard(userId, id);
    case "codes": return cardCodes(userId, id);
    case "wallet": return walletLink(userId, id, p.key);
    case "simulate_activation": await simulateActivation(userId, id, p.key); break;
    case "simulate_purchase": {
      const amount = parseUsd(p.amount);
      if (!amount) throw new UserError("Enter an amount above zero.");
      await simulatePurchase(userId, id, { ...p, amount }, p.key);
      break;
    }
    default: await setFrozen(userId, id, p.action === "freeze", p.key);
  }
  return { ok: true };
});
