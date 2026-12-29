import { after } from "next/server";
import { rateLimit, userRoute } from "@/server/http";
import { overview } from "@/server/overview";
import { reconcile } from "@/server/reconcile";

export const maxDuration = 60;

export const GET = userRoute(async ({ userId }) => {
  await rateLimit(`me:${userId}`, 120, 60);
  // Catch up on anything in flight without slowing the page down, at most every 15 seconds.
  after(async () => {
    const due = await rateLimit(`reconcile:${userId}`, 1, 15).then(() => true, () => false);
    if (due) await reconcile(userId, 5).catch((e) => console.error("reconcile", e));
  });
  return overview(userId);
});
