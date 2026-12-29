import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, type Tx } from "@/server/db";
import { getBalances, InsufficientFunds, lockUser, move } from "@/server/ledger";
import { type CardTxn, fundRoundups, recordCardTransaction } from "@/server/vault";

vi.mock("server-only", () => ({}));
const run = process.env.DATABASE_URL ? describe : describe.skip;

run("ledger and Change Vault (Postgres)", () => {
  let userId: string, cardId: string, n = 0;
  const balances = () => db().begin((tx) => getBalances(tx, userId));
  const reserve = (amount: bigint) => db().begin(async (tx) => {
    await lockUser(tx, userId);
    await move(tx, { userId, from: "wallet", to: "investment", amount, kind: "allocate", reference: `alloc:${userId}:${n++}` });
    await fundRoundups(tx, userId);
  });
  const txn = (o: Partial<CardTxn> = {}): CardTxn => ({
    userId, cardId, reference: `p-${userId}`, kind: "purchase", status: "settled", merchant: "Cafe", amount: 8_400_000n, currency: "USD", ...o,
  });
  const record = (o?: Partial<CardTxn>) => db().begin((tx) => recordCardTransaction(tx, txn(o)));
  const refund = (o: Partial<CardTxn> = {}) => record({ reference: `r-${userId}-${n++}`, originalReference: `p-${userId}`, kind: "refund", ...o });

  beforeEach(async () => {
    [{ id: userId }] = await db()`insert into users default values returning id`;
    [{ id: cardId }] = await db()`insert into cards (user_id, status) values (${userId}, 'active') returning id`;
  });
  afterAll(() => db().end());

  it("saves change once, however often the event is delivered", async () => {
    await reserve(50_000_000n);
    await Promise.all(Array.from({ length: 6 }, () => record()));
    expect(await balances()).toMatchObject({ investment: 49_400_000n, change: 600_000n, wallet: -50_000_000n });
  });
  it("ignores pending and declined purchases, then counts the settlement", async () => {
    await reserve(5_000_000n);
    await record({ status: "pending" });
    expect((await balances()).change).toBe(0n);
    await record();
    await record({ status: "pending" });
    expect((await balances()).change).toBe(600_000n);
    await record({ reference: `d-${userId}`, status: "declined" });
    expect((await balances()).change).toBe(600_000n);
  });
  it("holds round-ups the reserve can't cover until it can", async () => {
    await record();
    expect((await balances()).change).toBe(0n);
    await reserve(1_000_000n);
    expect(await balances()).toMatchObject({ investment: 400_000n, change: 600_000n });
  });
  it("undoes on full refund, once, but not on a partial one", async () => {
    await reserve(5_000_000n);
    await record();
    await refund({ amount: 2_000_000n });
    expect((await balances()).change).toBe(600_000n);
    await refund({ amount: 6_400_000n });
    await refund();
    expect(await balances()).toMatchObject({ change: 0n, investment: 5_000_000n });
  });
  it("handles a refund that arrives before its purchase", async () => {
    await reserve(5_000_000n);
    await refund();
    await record();
    expect(await balances()).toMatchObject({ change: 0n, investment: 5_000_000n });
  });
  it("keeps change that was already invested", async () => {
    await reserve(5_000_000n);
    await record();
    await db().begin(async (tx) => {
      await lockUser(tx, userId);
      await move(tx, { userId, from: "change", to: "external", amount: 600_000n, kind: "invest", reference: `inv:${userId}` });
    });
    await record({ status: "reversed" });
    const [r] = await db()`select status from roundups where user_id = ${userId}`;
    expect(r.status).toBe("kept_after_refund");
    expect((await balances()).change).toBe(0n);
  });
  it("refuses overdrafts, even when raced", async () => {
    await reserve(1_000_000n);
    const spend = (i: number) => db().begin(async (tx) => {
      await lockUser(tx, userId);
      await move(tx, { userId, from: "investment", to: "external", amount: 700_000n, kind: "x", reference: `x:${userId}:${i}` });
    });
    const res = await Promise.allSettled([0, 1, 2, 3].map(spend));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((res.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(InsufficientFunds);
    expect((await balances()).investment).toBe(300_000n);
  });
  it("rejects unbalanced or edited ledger rows in the database itself", async () => {
    await expect(db().begin(async (tx: Tx) => {
      const [t] = await tx`insert into ledger_transactions (user_id, kind, reference) values (${userId}, 'bad', ${`bad:${userId}`}) returning id`;
      await tx`insert into ledger_entries (transaction_id, user_id, account, amount) values (${t.id}, ${userId}, 'change', 5)`;
    })).rejects.toThrow(/balance/);
    await reserve(1_000_000n);
    await expect(db()`update ledger_entries set amount = 9 where user_id = ${userId}`).rejects.toThrow(/append-only/);
  });
});
