import { z } from "zod";
import { body, userRoute, uuid } from "@/server/http";
import { submitBurn } from "@/server/transfers";

export const POST = userRoute(async ({ req, userId, params }) => {
  const { hash } = await body(req, z.object({ hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }));
  await submitBurn(userId, uuid(params.id), hash.toLowerCase());
  return { ok: true };
});
