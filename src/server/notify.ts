import "server-only";
import { db } from "./db";

export async function notify(userId: string, kind: string, title: string, text: string | null, dedupe: string) {
  await db()`insert into notifications (user_id, kind, title, body, dedupe_key)
             values (${userId}, ${kind}, ${title}, ${text}, ${dedupe}) on conflict (dedupe_key) do nothing`;
}
