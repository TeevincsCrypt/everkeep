import type { Tx } from "./db";

export type Account =
  | "wallet" | "external" | "spending" | "investment" | "change" | "card_transit" | "invest_transit" | "send_transit";

export class InsufficientFunds extends Error {
  constructor(public account: Account) {
    super(`Not enough in ${account}`);
  }
}

/** Serialises every balance-changing operation for one person. Call first in the transaction. */
export async function lockUser(tx: Tx, userId: string) {
  const rows = await tx`select id from users where id = ${userId} for update`;
  if (!rows.length) throw new Error("Unknown user");
}

export async function getBalances(tx: Tx, userId: string): Promise<Record<Account, bigint>> {
  const out: Record<Account, bigint> = {
    wallet: 0n, external: 0n, spending: 0n, investment: 0n, change: 0n, card_transit: 0n, invest_transit: 0n, send_transit: 0n,
  };
  for (const r of await tx`select account, amount from balances where user_id = ${userId}`)
    out[r.account as Account] = r.amount as bigint;
  return out;
}

/** USDC in the user's wallet that already has a purpose. */
export const earmarked = (b: Record<Account, bigint>) =>
  b.spending + b.investment + b.change + b.card_transit + b.invest_transit + b.send_transit;

/** What can leave from one place without touching money set aside for anything else. `usdc` is what the wallet really holds. */
export function available(b: Record<Account, bigint>, usdc: bigint, source: "wallet" | "spending" | "investment" | "change") {
  const own = source === "wallet" ? 0n : b[source];
  const free = usdc - (earmarked(b) - own);
  return source === "wallet" || free < own ? free : own;
}

/**
 * Move money between two accounts. `reference` makes it idempotent:
 * returns false, changing nothing, if that reference was already posted.
 * The caller must hold lockUser().
 */
export async function move(
  tx: Tx,
  p: { userId: string; from: Account; to: Account; amount: bigint; kind: string; reference: string; memo?: string },
): Promise<boolean> {
  if (p.amount <= 0n) throw new Error("Amount must be positive");
  if (p.from === p.to) throw new Error("Accounts must differ");
  const [t] = await tx`
    insert into ledger_transactions (user_id, kind, reference, memo)
    values (${p.userId}, ${p.kind}, ${p.reference}, ${p.memo ?? null})
    on conflict (reference) do nothing returning id`;
  if (!t) return false;
  if (p.from !== "wallet" && p.from !== "external") {
    const b = await getBalances(tx, p.userId);
    if (b[p.from] < p.amount) throw new InsufficientFunds(p.from);
  }
  for (const [account, amount] of [[p.from, -p.amount], [p.to, p.amount]] as const) {
    await tx`insert into ledger_entries (transaction_id, user_id, account, amount)
             values (${t.id}, ${p.userId}, ${account}, ${amount.toString()})`;
    // Row is created at zero first: a CHECK runs on the proposed insert row even when it conflicts.
    await tx`insert into balances (user_id, account) values (${p.userId}, ${account}) on conflict do nothing`;
    await tx`update balances set amount = amount + ${amount.toString()}::bigint, updated_at = now()
             where user_id = ${p.userId} and account = ${account}`;
  }
  return true;
}
