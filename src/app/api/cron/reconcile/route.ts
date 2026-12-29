import { timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { required } from "@/server/env";
import { json } from "@/server/http";
import { reconcile } from "@/server/reconcile";

export const maxDuration = 60;

/** Finishes work people walked away from. Vercel Schedules sends CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  const want = Buffer.from(`Bearer ${required("CRON_SECRET")}`);
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return json({ error: "Unauthorized" }, 401);
  const result = await reconcile(null);
  await db()`delete from auth_nonces where expires_at < now() - interval '1 day'`;
  await db()`delete from rate_limits where window_start < now() - interval '1 day'`;
  await db()`update investments set status = 'expired' where status = 'awaiting_approval' and created_at < now() - interval '1 hour'`;
  return json(result);
}
