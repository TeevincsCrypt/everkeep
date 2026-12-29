import { publicRoute } from "@/server/http";
import { endSession } from "@/server/session";

export const POST = publicRoute(async () => {
  await endSession();
  return { ok: true };
});
