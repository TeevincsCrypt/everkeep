import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({ outcome: "confirmed", usdc: 0n, paid: 0n, n: 0, submits: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/http", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/access", () => ({ requireMoneyAccess: async () => {} }));
vi.mock("@/server/stocks", () => ({ stockProvider: () => ({
  id: "test", assets: async () => [{ ticker: "AAPL", mint: "apple" }, { ticker: "TSLA", mint: "tesla" }], submit: async () => { chain.submits++; },
  buildBuy: async (wallet: string) => {
    const payer = new PublicKey(wallet);
    const message = new TransactionMessage({ payerKey: payer, recentBlockhash: PublicKey.default.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: payer, toPubkey: payer, lamports: 1 })] }).compileToV0Message();
    return { transaction: Buffer.from(new VersionedTransaction(message).serialize()).toString("base64"), fingerprint: "f", out: 5n, minOut: null, fee: null };
  },
}) }));
vi.mock("@/server/solana", () => ({
  walletBalances: async () => ({ usdc: chain.usdc, lamports: 1n }), checkSigned: (s: string) => (s === "signed" ? {} : null), signatureOf: () => `inv-${Date.now()}-${chain.n++}`,
  transactionOutcome: async () => chain.outcome, tokenDelta: async (_h: string, _a: string, mint: string) => ({ delta: mint === "apple" ? 5n : -chain.paid, decimals: 6 }),
}));
import { db } from "@/server/db";
import { type InvestSource, prepareInvestment, settleInvestment, submitInvestment } from "@/server/investments";
import { getBalances, lockUser, move } from "@/server/ledger";

(process.env.DATABASE_URL ? describe : describe.skip)("investing", () => {
  let userId: string;
  const bal = () => db().begin((tx) => getBalances(tx, userId));
  const prepare = (amount: bigint, source: InvestSource, key: string = crypto.randomUUID(), ticker = "AAPL") => prepareInvestment(userId, { ticker, amount, source, key });
  beforeEach(async () => { // $60 held: 30 spending, 20 investing, 5 change, 5 free
    [{ id: userId }] = await db()`insert into users default values returning id`;
    await db()`insert into wallets (user_id, chain, wallet_type, address) values (${userId}, 'solana', 'everkeep', ${Keypair.generate().publicKey.toBase58()})`;
    Object.assign(chain, { outcome: "confirmed", usdc: 60_000_000n, paid: 10_000_000n, submits: 0 });
    await db().begin(async (tx) => {
      await lockUser(tx, userId);
      for (const [to, amount] of [["spending", 30_000_000n], ["investment", 20_000_000n], ["change", 5_000_000n]] as const) await move(tx, { userId, from: "wallet", to, amount, kind: "a", reference: `${to}:${userId}` });
    });
  });
  afterAll(() => db().end());

  it("buys with set-aside money once, without touching change or spending", async () => {
    const { id } = await prepare(10_000_000n, "investment");
    expect(await bal()).toMatchObject({ investment: 20_000_000n, invest_transit: 0n });
    await expect(submitInvestment(userId, id, "forged")).rejects.toThrow(/doesn't match/);
    await Promise.all([submitInvestment(userId, id, "signed"), submitInvestment(userId, id, "signed")]);
    expect(await bal()).toMatchObject({ investment: 10_000_000n, change: 5_000_000n, spending: 30_000_000n, invest_transit: 0n, external: 10_000_000n });
    expect(chain.submits).toBe(1);
  });
  it("still buys with spare change", async () => {
    chain.paid = 5_000_000n;
    await submitInvestment(userId, (await prepare(5_000_000n, "change")).id, "signed");
    expect(await bal()).toMatchObject({ change: 0n, investment: 20_000_000n, external: 5_000_000n });
  });
  it("puts failed or unspent money back where it came from", async () => {
    chain.outcome = "failed";
    for (const source of ["change", "investment"] as const) await submitInvestment(userId, (await prepare(5_000_000n, source)).id, "signed");
    expect(await bal()).toMatchObject({ investment: 20_000_000n, change: 5_000_000n, invest_transit: 0n });
    const rows = await db()`select error from investments where user_id = ${userId} order by created_at`;
    expect(rows.map((r) => r.error)).toEqual([expect.stringMatching(/Change Vault/), expect.stringMatching(/set aside for investing/)]);
    Object.assign(chain, { outcome: "confirmed", paid: 9_900_000n });
    await submitInvestment(userId, (await prepare(10_000_000n, "investment")).id, "signed");
    expect(await bal()).toMatchObject({ investment: 10_100_000n, change: 5_000_000n, external: 9_900_000n });
  });
  it("holds the money while a purchase is pending, so it can't be used twice", async () => {
    chain.outcome = "pending"; chain.paid = 20_000_000n;
    const [a, b] = [await prepare(20_000_000n, "investment"), await prepare(20_000_000n, "investment")];
    await submitInvestment(userId, a.id, "signed");
    expect(await bal()).toMatchObject({ investment: 0n, invest_transit: 20_000_000n });
    await expect(submitInvestment(userId, b.id, "signed")).rejects.toThrow(/investment/);
    chain.outcome = "confirmed";
    await settleInvestment(a.id); await settleInvestment(a.id);
    expect(await bal()).toMatchObject({ investment: 0n, invest_transit: 0n, external: 20_000_000n });
  });
  it("only offers what is really there, and never money meant for something else", async () => {
    await expect(prepare(20_000_001n + 9_999n, "investment")).rejects.toThrow(/\$20\.00 set aside/);
    await expect(prepare(6_000_000n, "change")).rejects.toThrow(/\$5\.00 in your Change Vault/);
    await expect(prepare(990_000n, "investment")).rejects.toThrow(/smallest/);
    chain.usdc = 45_000_000n; // spent elsewhere: only $10 is left beyond spending and change
    await expect(prepare(10_010_000n, "investment")).rejects.toThrow(/doesn't hold enough/);
    await prepare(10_000_000n, "investment");
  });
  it("won't reuse an order after its source or stock changes", async () => {
    const key = crypto.randomUUID(), { id } = await prepare(5_000_000n, "change", key);
    expect((await prepare(5_000_000n, "change", key)).id).toBe(id);
    await expect(prepare(5_000_000n, "investment", key)).rejects.toThrow(/again/);
    await expect(prepare(5_000_000n, "change", key, "TSLA")).rejects.toThrow(/again/);
  });
});
