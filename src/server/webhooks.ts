import "server-only";
import { z } from "zod";
import { syncCard, syncCardPayment } from "./cards";
import { db } from "./db";
import { notify } from "./notify";
import { vibedMode } from "./vibed";

const event = z.object({
  id: z.string().min(1).max(200), type: z.string().max(80), livemode: z.boolean().optional(),
  data: z.object({ card_id: z.string().nullish(), payment: z.object({ id: z.string() }).loose().nullish() }).loose().default({}),
}).loose();

/**
 * Events are signals, not facts: each one makes us re-read the card or payment from Vibed. That makes
 * handling safe under duplicates, retries and events that arrive out of order.
 */
export async function handleVibedEvent(raw: string) {
  const e = event.parse(JSON.parse(raw));
  // One-time codes are read live by the cardholder and never stored.
  const data = { ...e.data, ...("code" in e.data && { code: "[redacted]" }) };
  const [row] = await db()`insert into webhook_events (provider, event_id, event_type, payload) values ('vibed', ${e.id}, ${e.type}, ${db().json({ data } as never)})
    on conflict (provider, event_id) do update set event_type = webhook_events.event_type returning id, status`;
  if (row.status === "processed" || row.status === "ignored") return "duplicate";
  const finish = (status: string, error: string | null = null) => db()`update webhook_events set status = ${status}, error = ${error}, processed_at = now() where id = ${row.id}`;
  if (e.livemode === false && vibedMode() === "live") {
    await finish("ignored");
    return "ignored";
  }
  try {
    let handled = true;
    if (e.type.startsWith("payment.") && e.data.payment) {
      const [p] = await db()`select id from card_payments where provider_payment_id = ${e.data.payment.id}`;
      if (p) await syncCardPayment(p.id);
    } else if (e.type === "balance.low") console.error("Vibed API balance is low: add funds at vibed.cards/developers");
    else if (/^(card|topup)\./.test(e.type) && e.data.card_id) {
      const id = await syncCard(e.data.card_id);
      const [c] = id ? await db()`select user_id from cards where id = ${id}` : [];
      const text: Record<string, [string, string | null]> = {
        "card.transaction": ["New card activity", "Open Activity to see the details."], "card.otp": ["Your verification code is ready", "Open your card to see it."],
        "card.failed": ["Your card couldn't be switched on", "We're looking into it and your payment."], "topup.failed": ["A top-up didn't complete", "We're looking into it."],
      };
      if (c && text[e.type]) await notify(c.user_id, "card", ...text[e.type], `vibed:${e.id}`);
      if (e.type === "card.failed" || e.type === "topup.failed") console.error(`NEEDS REVIEW: ${e.type} for card ${e.data.card_id}`);
    } else handled = false;
    await finish(handled ? "processed" : "ignored");
    return handled ? "processed" : "ignored";
  } catch (err) {
    await finish("failed", err instanceof Error ? err.message.slice(0, 500) : "error");
    throw err;
  }
}
