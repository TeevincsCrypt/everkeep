import { rateLimit, userRoute } from "@/server/http";
import { overview } from "@/server/overview";

export const GET = userRoute(async ({ userId }) => {
  await rateLimit(`me:${userId}`, 120, 60);
  return overview(userId);
});
