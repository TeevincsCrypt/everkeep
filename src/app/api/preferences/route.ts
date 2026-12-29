import { z } from "zod";
import { parseUsd, USD } from "@/lib/money";
import { db } from "@/server/db";
import { body, userRoute } from "@/server/http";

const money = z.string().transform((s, ctx) => parseUsd(s) ?? (ctx.addIssue({ code: "custom", message: "amount" }), z.NEVER));
const schema = z.object({
  roundupsEnabled: z.boolean(), roundTo: z.enum(["1", "5"]), minPurchase: money,
  mode: z.enum(["invest", "save"]), threshold: money.refine((v) => v >= USD),
  assets: z.array(z.string().regex(/^[A-Z.]{1,8}$/)).max(12),
});

export const PUT = userRoute(async ({ req, userId }) => {
  const p = await body(req, schema);
  const v = [BigInt(p.roundTo) * USD, p.minPurchase, p.threshold].map(String);
  await db()`insert into investment_preferences (user_id, roundups_enabled, round_to, min_purchase, mode, investment_threshold, selected_assets)
    values (${userId}, ${p.roundupsEnabled}, ${v[0]}, ${v[1]}, ${p.mode}, ${v[2]}, ${p.assets})
    on conflict (user_id) do update set roundups_enabled = excluded.roundups_enabled, round_to = excluded.round_to,
      min_purchase = excluded.min_purchase, mode = excluded.mode, investment_threshold = excluded.investment_threshold,
      selected_assets = excluded.selected_assets, updated_at = now()`;
  return { ok: true };
});
