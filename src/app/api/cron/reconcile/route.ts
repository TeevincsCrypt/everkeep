import { timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { required } from "@/server/env";
import { json } from "@/server/http";
import { settleSponsorship } from "@/server/sponsorship";
import { advanceTransfer } from "@/server/transfers";

export const maxDuration = 60;

/** Finishes work people walked away from. Vercel Cron sends CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  const want = Buffer.from(`Bearer ${required("CRON_SECRET")}`);
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return json({ error: "Unauthorized" }, 401);
  const jobs = [
    ...(await db()`select id from transfers where status in ('burn_submitted','awaiting_attestation','minting') order by updated_at limit 10`).map((r) => advanceTransfer(r.id)),
    ...(await db()`select id from gas_sponsorships where status in ('pending','submitted') order by updated_at limit 10`).map((r) => settleSponsorship(r.id)),
  ];
  const res = await Promise.allSettled(jobs);
  res.forEach((r) => r.status === "rejected" && console.error("reconcile", r.reason));
  await db()`delete from auth_nonces where expires_at < now() - interval '1 day'`;
  await db()`delete from rate_limits where window_start < now() - interval '1 day'`;
  return json({ jobs: res.length, failed: res.filter((r) => r.status === "rejected").length });
}
