import "server-only";
import { settleCardPayment, syncCard } from "./cards";
import { db } from "./db";
import { settleInvestment } from "./investments";
import { settleSend } from "./sends";
import { settleSponsorship } from "./sponsorship";
import { advanceTransfer } from "./transfers";

/** Finishes anything still in flight, for one person or for everyone. Every step is safe to repeat. */
export async function reconcile(userId: string | null, limit = 10) {
  const sql = db();
  const mine = userId ? sql`and user_id = ${userId}` : sql``;
  const [transfers, sponsorships, payments, investments, cards, sends] = await Promise.all([
    sql`select id from transfers where status in ('burn_submitted','awaiting_attestation','minting') ${mine} order by updated_at limit ${limit}`,
    sql`select id from gas_sponsorships where status in ('pending','submitted') ${mine} order by updated_at limit ${limit}`,
    sql`select id from card_payments where (status in ('sending','paid') or (status = 'completed' and signature is not null and settled_at is null)) ${mine} order by updated_at limit ${limit}`,
    sql`select id from investments where status = 'submitted' ${mine} order by updated_at limit ${limit}`,
    process.env.VIBED_API_KEY ? sql`select vibed_card_id as id from cards where status <> 'failed' and vibed_card_id is not null and synced_at < now() - interval '45 seconds' ${mine} order by synced_at limit ${limit}` : [],
    sql`select id from sends where status = 'sending' ${mine} order by updated_at limit ${limit}`,
  ]);
  const results = await Promise.allSettled([
    ...transfers.map((r) => advanceTransfer(r.id)), ...sponsorships.map((r) => settleSponsorship(r.id)), ...payments.map((r) => settleCardPayment(r.id)),
    ...investments.map((r) => settleInvestment(r.id)), ...cards.map((r) => syncCard(r.id)), ...sends.map((r) => settleSend(r.id)),
  ]);
  const failed = results.filter((r) => r.status === "rejected");
  failed.forEach((r) => console.error("reconcile", r.reason));
  return { jobs: results.length, failed: failed.length };
}
