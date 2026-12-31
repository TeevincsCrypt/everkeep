import { db } from "@/server/db";
import { rateLimit, UserError, userRoute, uuid } from "@/server/http";
import { advanceTransfer } from "@/server/transfers";

export const maxDuration = 60;

/** Polled by the progress screen. Always answers with the recorded state, even if a chain call fails. */
export const POST = userRoute(async ({ userId, params }) => {
  const id = uuid(params.id);
  await rateLimit(`advance:${userId}`, 60, 60);
  const read = () => db()`select id, source_chain, status, amount, max_fee, received_amount, burn_tx, mint_tx, destination_address, min_finality, error, created_at, completed_at
    from transfers where id = ${id} and user_id = ${userId}`;
  if (!(await read()).length) throw new UserError("We couldn't find that transfer.", 404);
  let delayed = false;
  await advanceTransfer(id).catch((e) => {
    console.error("advance", id, e);
    delayed = true;
  });
  const [transfer] = await read();
  const [s] = await db()`select status, lamports, signature from gas_sponsorships where transfer_id = ${id}`;
  return { transfer, sponsorship: s ?? null, delayed };
});
