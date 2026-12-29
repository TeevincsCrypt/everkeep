import { required } from "@/server/env";
import { json } from "@/server/http";
import { validSignature } from "@/server/vibed";
import { handleVibedEvent } from "@/server/webhooks";

export const maxDuration = 60;

export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  if (!process.env.VIBED_WEBHOOK_SECRET) return json({ error: "Not configured" }, 503);
  if (raw.length > 100_000 || !validSignature(raw, req.headers.get("x-vibed-signature"), required("VIBED_WEBHOOK_SECRET"))) return json({ error: "Invalid signature" }, 401);
  try {
    return json({ ok: true, result: await handleVibedEvent(raw.toString("utf8")) });
  } catch (e) {
    console.error("vibed webhook", e);
    return json({ error: "Processing failed" }, 500);
  }
}
