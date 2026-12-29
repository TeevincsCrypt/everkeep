import "server-only";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { db } from "./db";
import { NotConfigured, required } from "./env";
import { InsufficientFunds } from "./ledger";
import { sessionUserId } from "./session";

/** An error whose message is safe and useful to show the person. */
export class UserError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const json = (data: unknown, status = 200) =>
  new NextResponse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function fail(e: unknown) {
  if (e instanceof UserError) return json({ error: e.message }, e.status);
  if (e instanceof ZodError) return json({ error: "That request wasn't valid. Check the details and try again." }, 400);
  if (e instanceof InsufficientFunds) return json({ error: "There isn't enough set aside for that." }, 409);
  if (e instanceof NotConfigured) {
    console.error(e.message);
    return json({ error: "This feature isn't switched on yet.", code: "not_configured" }, 503);
  }
  console.error(e);
  return json({ error: "Something went wrong on our side. Nothing was changed by this step. Please try again." }, 500);
}

type Ctx = { params: Promise<Record<string, string>> };

function checkOrigin(req: Request) {
  if (req.method === "GET") return;
  if (req.headers.get("origin") !== new URL(required("NEXT_PUBLIC_APP_URL")).origin)
    throw new UserError("Open Everkeep from its own address and try again.", 403);
}

export const publicRoute = (fn: (req: Request) => Promise<unknown>) => async (req: Request) => {
  try {
    checkOrigin(req);
    return json(await fn(req));
  } catch (e) {
    return fail(e);
  }
};

export const userRoute =
  (fn: (a: { req: Request; userId: string; params: Record<string, string> }) => Promise<unknown>) =>
  async (req: Request, ctx: Ctx) => {
    try {
      checkOrigin(req);
      const userId = await sessionUserId();
      if (!userId) throw new UserError("Please sign in again.", 401);
      return json(await fn({ req, userId, params: await ctx.params }));
    } catch (e) {
      return fail(e);
    }
  };

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  return schema.parse(await req.json().catch(() => null));
}

/** Fixed-window limiter in Postgres, so it holds across serverless instances. */
export async function rateLimit(key: string, max: number, seconds: number) {
  const [r] = await db()`
    insert into rate_limits (key, window_start, count)
    values (${key}, to_timestamp(floor(extract(epoch from now()) / ${seconds}::int) * ${seconds}::int), 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`;
  if (r.count > max) throw new UserError("Too many attempts. Wait a minute and try again.", 429);
}
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
export const uuid = (s: string) => z.uuid().parse(s);
