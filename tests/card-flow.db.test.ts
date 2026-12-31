import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({ outcome: "confirmed", usdc: 200_000_000n, n: 0 }));
vi.hoisted(() => { process.env.NEXT_PUBLIC_SOLANA_NETWORK = "mainnet-beta"; process.env.VIBED_API_KEY = "vbd_live_unit_test"; process.env.MONEY_ACCESS = "open"; });
vi.mock("server-only", () => ({}));
vi.mock("@/server/http", async () => ({ UserError: class extends Error {} }));
vi.mock("@/server/solana", () => ({
  walletBalances: async () => ({ usdc: chain.usdc, lamports: 0n }), buildUsdcPayment: async () => ({ transaction: "t", message: "m" }),
  checkSigned: (s: string) => (s === "signed" ? {} : null), cosign: () => ({ signedTx: "x", signature: `sig-${Date.now()}-${chain.n++}` }),
  broadcast: async () => "", transactionOutcome: async () => chain.outcome,
}));

import { buildCardPayment, createCardPayment, submitCardPayment, syncCard } from "@/server/cards";
import { db } from "@/server/db";
import { getBalances, lockUser, move } from "@/server/ledger";
import { handleVibedEvent } from "@/server/webhooks";

/** A stand-in for Vibed's documented responses. No network is used. */
const fake = { payStatus: "waiting", rows: [] as object[], posts: [] as string[], cardId: "", payId: "", userId: "" };
vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
  const path = url.replace("https://vibed.cards/api/v1", "");
  if (init.method === "POST") fake.posts.push(new Headers(init.headers).get("idempotency-key")!);
  const pay = { id: fake.payId, status: fake.payStatus, card_id: fake.payStatus === "completed" ? fake.cardId : null, amount_usd: 50, pay_amount: 71.6, fee_usd: 0, pay_currency: "USDC", pay_network: "solana", pay_address: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk" };
  const body = path.startsWith("/payments") ? pay : path.endsWith("/transactions") ? { data: fake.rows } : { id: fake.cardId, status: "active", last4: "4242", balance_usd: 50, frozen: false, client_ref: fake.userId };
  return new Response(JSON.stringify(body));
});

(process.env.DATABASE_URL ? describe : describe.skip)("paying for a card", () => {
  let userId: string;
  const bal = () => db().begin((tx) => getBalances(tx, userId));
  const create = (key = crypto.randomUUID() as string) => createCardPayment(userId, { purpose: "card", amount: 50_000_000n, phone: "+14155550123", key });
  const event = (id: string, type: string, data: object) => handleVibedEvent(JSON.stringify({ id, type, livemode: true, data }));

  beforeEach(async () => {
    [{ id: userId }] = await db()`insert into users default values returning id`;
    await db()`insert into wallets (user_id, chain, wallet_type, address) values (${userId}, 'solana', 'everkeep', ${`addr-${userId}`})`;
    Object.assign(fake, { payStatus: "waiting", rows: [], posts: [], cardId: `pp_${userId}`, payId: `pay_${userId}`, userId });
    Object.assign(chain, { outcome: "confirmed", usdc: 200_000_000n });
    await db().begin(async (tx) => {
      await lockUser(tx, userId);
      await move(tx, { userId, from: "wallet", to: "spending", amount: 150_000_000n, kind: "a", reference: `s:${userId}` });
      await move(tx, { userId, from: "wallet", to: "investment", amount: 50_000_000n, kind: "a", reference: `i:${userId}` });
    });
  });
  afterAll(() => db().end());

  it("charges spending once and creates the card", async () => {
    const key = crypto.randomUUID();
    const id = await create(key);
    expect(await create(key)).toBe(id);
    expect(fake.posts).toHaveLength(1);
    await buildCardPayment(userId, id);
    await expect(submitCardPayment(userId, id, "forged")).rejects.toThrow();
    fake.payStatus = "completed";
    await Promise.all([submitCardPayment(userId, id, "signed"), submitCardPayment(userId, id, "signed")]);
    expect(await bal()).toMatchObject({ spending: 78_400_000n, card_transit: 0n, external: 71_600_000n, investment: 50_000_000n });
    const [c] = await db()`select last_four, provider_balance from cards where user_id = ${userId}`;
    expect(c).toMatchObject({ last_four: "4242", provider_balance: 50_000_000n });
    await expect(create()).rejects.toThrow(/already have a card/);
  });
  it("gives the money back when the transaction never lands, then lets them retry", async () => {
    const id = await create();
    await buildCardPayment(userId, id);
    chain.outcome = "dead";
    await submitCardPayment(userId, id, "signed");
    expect(await bal()).toMatchObject({ spending: 150_000_000n, card_transit: 0n });
    await buildCardPayment(userId, id);
    chain.outcome = "confirmed";
    await submitCardPayment(userId, id, "signed");
    expect((await bal()).spending).toBe(78_400_000n);
  });
  it("never dips into investing money", async () => {
    const id = await create();
    chain.usdc = 100_000_000n; // 50 of this is reserved for investing
    await expect(buildCardPayment(userId, id)).rejects.toThrow(/investing money/);
  });
  it("flags a payment that arrived without producing a card", async () => {
    const id = await create();
    await buildCardPayment(userId, id);
    fake.payStatus = "failed";
    await submitCardPayment(userId, id, "signed");
    const [p] = await db()`select status from card_payments where id = ${id}`;
    expect(p.status).toBe("needs_review");
    expect((await bal()).card_transit).toBe(0n);
  });
  it("turns webhooks into one round-up, undoes it on refund, and stores no codes", async () => {
    await syncCard(fake.cardId, userId);
    fake.rows = [{ id: "1", description: "Apple Store", amount_usd: -8.4, status: "success", date: "2026-12-29T10:00:00Z" }];
    const id = `evt-${userId}`;
    expect(await event(id, "card.transaction", { card_id: fake.cardId })).toBe("processed");
    expect(await event(id, "card.transaction", { card_id: fake.cardId })).toBe("duplicate");
    await event(`${id}-b`, "card.transaction", { card_id: fake.cardId });
    expect(await bal()).toMatchObject({ change: 600_000n, investment: 49_400_000n });
    const [r] = await db()`select suggested_company from roundups where user_id = ${userId}`;
    expect(r.suggested_company).toBe("AAPL");
    fake.rows.push({ id: "2", description: "Apple Store", amount_usd: 8.4, status: "success", date: "2026-12-29T11:00:00Z" });
    await event(`${id}-c`, "card.transaction", { card_id: fake.cardId });
    expect(await bal()).toMatchObject({ change: 0n, investment: 50_000_000n });
    await event(`${id}-otp`, "card.otp", { card_id: fake.cardId, code: "482913", kind: "payment_3ds" });
    const [e] = await db()`select payload::text as p from webhook_events where event_id = ${`${id}-otp`}`;
    expect(e.p).not.toContain("482913");
  });
  it("ignores sandbox events on a live key", async () => {
    expect(await handleVibedEvent(JSON.stringify({ id: `t-${userId}`, type: "card.transaction", livemode: false, data: { card_id: fake.cardId } }))).toBe("ignored");
  });

  it("keeps real money out until access is opened", async () => {
    const mine = `0x${crypto.randomUUID().replaceAll("-", "")}abcdef01`;
    await db()`insert into wallets (user_id, chain, wallet_type, address) values (${userId}, 'base', 'external', ${mine})`;
    try {
      for (const closed of ["", "yes", "0x1234", `0x${"0".repeat(40)}`]) {
        process.env.MONEY_ACCESS = closed;
        await expect(create()).rejects.toThrow(/small group/);
      }
      expect(fake.posts).toHaveLength(0);
      process.env.MONEY_ACCESS = `0x${"0".repeat(40)}, ${mine.toUpperCase().replace("0X", "0x")}`;
      await expect(create()).resolves.toBeTruthy();
    } finally { process.env.MONEY_ACCESS = "open"; }
  });

  it("refuses more than the launch limit", async () => {
    await expect(createCardPayment(userId, { purpose: "card", amount: 500_010_000n, phone: "+14155550123", key: crypto.randomUUID() })).rejects.toThrow(/most you can add/);
    expect(fake.posts).toHaveLength(0);
  });
});
