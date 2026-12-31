import "server-only";
import { isMainnet } from "@/lib/chains";
import { db } from "./db";
import { UserError } from "./http";

export type Access = "closed" | "invited" | "open";
const setting = () => (process.env.MONEY_ACCESS ?? "").trim().toLowerCase();

/** Who may bring in or commit money. The demo is open; real money stays closed until someone deliberately opens it. */
export function accessMode(): Access {
  if (!isMainnet || setting() === "open") return "open";
  return invited().length ? "invited" : "closed";
}
const invited = () => setting().split(/[\s,]+/).filter((a) => /^0x[0-9a-f]{40}$/.test(a));

export async function hasMoneyAccess(userId: string) {
  const mode = accessMode();
  if (mode !== "invited") return mode === "open";
  const [w] = await db()`select address from wallets where user_id = ${userId} and chain = 'base'`;
  return !!w && invited().includes(w.address.toLowerCase());
}
/** Guards new money only. Finishing what someone already started is never blocked. */
export async function requireMoneyAccess(userId: string) {
  if (!(await hasMoneyAccess(userId))) throw new UserError("Everkeep is opening to a small group first, and this wallet isn't on the list yet.", 403);
}
