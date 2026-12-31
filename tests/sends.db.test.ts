import { Keypair } from "@solana/web3.js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({ outcome: "confirmed", usdc: 0n, lamports: 0n, fees: 1_000_000_000n, isWallet: true, canReceive: true, openingCost: 0n, opener: "", n: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/http", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/solana", () => ({
  walletBalances: async () => ({ usdc: chain.usdc, lamports: chain.lamports }), relayerLamports: async () => chain.fees,
  recipient: async () => ({ isWallet: chain.isWallet, canReceive: chain.canReceive, neverUsed: false, openingCost: chain.openingCost, walletMinimum: 890_880n }),
  buildUsdcPayment: async (_o: string, _t: string, _a: bigint, opener: string) => { chain.opener = opener; return { transaction: "t", message: "m" }; },
  checkSigned: (s: string) => (s === "signed" ? {} : null), cosign: () => ({ signedTx: "x", signature: `send-${Date.now()}-${chain.n++}` }),
  broadcast: async () => "", transactionOutcome: async () => chain.outcome,
}));
import { db } from "@/server/db";
import { getBalances, lockUser, move } from "@/server/ledger";
import { buildSend, createSend, settleSend, type Source, submitSend } from "@/server/sends";

(process.env.DATABASE_URL ? describe : describe.skip)("sending money out", () => {
  let userId: string, me: string;
  const friend = Keypair.generate().publicKey.toBase58();
  const bal = () => db().begin((tx) => getBalances(tx, userId));
  const create = (amount: bigint, source: Source = "wallet", to = friend, key: string = crypto.randomUUID()) => createSend(userId, { to, amount, source, key });
  const send = async (amount: bigint, source: Source) => { const { id } = await create(amount, source); await buildSend(userId, id); return { id, ...(await submitSend(userId, id, "signed")) }; };

  beforeEach(async () => {
    me = Keypair.generate().publicKey.toBase58();
    [{ id: userId }] = await db()`insert into users default values returning id`;
    await db()`insert into wallets (user_id, chain, wallet_type, address) values (${userId}, 'solana', 'everkeep', ${me})`;
    Object.assign(chain, { outcome: "confirmed", usdc: 100_000_000n, lamports: 5_000_000n, fees: 1_000_000_000n, isWallet: true, canReceive: true, openingCost: 0n });
    await db().begin(async (tx) => { // $100 held: 60 spending, 30 investing, 10 free
      await lockUser(tx, userId);
      await move(tx, { userId, from: "wallet", to: "spending", amount: 60_000_000n, kind: "a", reference: `s:${userId}` });
      await move(tx, { userId, from: "wallet", to: "investment", amount: 30_000_000n, kind: "a", reference: `i:${userId}` });
    });
  });
  afterAll(() => db().end());

  it("sends once, even when submitted twice at the same moment", async () => {
    const { id } = await create(20_000_000n, "spending");
    await buildSend(userId, id);
    await expect(submitSend(userId, id, "forged")).rejects.toThrow(/doesn't match/);
    await Promise.all([submitSend(userId, id, "signed"), submitSend(userId, id, "signed")]);
    expect(await bal()).toMatchObject({ spending: 40_000_000n, send_transit: 0n, external: 20_000_000n, investment: 30_000_000n });
    await expect(buildSend(userId, id)).rejects.toThrow(/already/);
  });
  it("only takes money from the place that was picked", async () => {
    await expect(create(10_000_001n, "wallet")).rejects.toThrow(/\$10\.00 not allocated/);
    await expect(create(30_000_001n, "investment")).rejects.toThrow(/investing/);
    await expect(create(1_000_000n, "change")).rejects.toThrow(/Change Vault/);
    chain.usdc = 80_000_000n; // $20 left from another app: the $10 free, and $10 that was set aside
    await expect(create(50_000_001n, "spending")).rejects.toThrow(/\$50\.00/);
  });
  it("can't promise the same free money twice while the first is on its way", async () => {
    chain.outcome = "pending";
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void) => { queueMicrotask(f); return 0; }) as never);
    const [a, b] = [await create(10_000_000n), await create(10_000_000n)];
    await buildSend(userId, a.id); await buildSend(userId, b.id);
    expect((await submitSend(userId, a.id, "signed")).status).toBe("sending");
    await expect(submitSend(userId, b.id, "signed")).rejects.toThrow(/\$0\.00/);
    vi.restoreAllMocks();
    chain.outcome = "confirmed"; chain.usdc = 90_000_000n;
    await settleSend(a.id); await settleSend(a.id);
    expect(await bal()).toMatchObject({ send_transit: 0n, external: 10_000_000n });
  });
  it.each(["dead", "failed"])("puts the money back where it came from when the network says %s", async (outcome) => {
    chain.outcome = outcome;
    const before = await bal();
    for (const source of ["wallet", "spending", "investment"] as const) expect((await send(5_000_000n, source)).status).toBe("failed");
    expect(await bal()).toEqual(before);
  });
  it("refuses addresses that would lose the money", async () => {
    for (const to of ["0x1111111111111111111111111111111111111111", "hello", friend.slice(6), `${friend}1`, me]) await expect(create(1_000_000n, "wallet", to)).rejects.toThrow();
    chain.isWallet = false;
    await expect(create(1_000_000n)).rejects.toThrow(/could be lost/);
    chain.isWallet = true; chain.canReceive = false;
    await expect(create(1_000_000n)).rejects.toThrow(/can't receive USDC/);
  });
  it("has the sender, not Everkeep, pay to open a new USDC account", async () => {
    chain.openingCost = 2_039_280n;
    const { id } = await create(1_000_000n);
    await buildSend(userId, id);
    expect(chain.opener).toBe(me);
    chain.lamports = 2_930_159n;
    await expect(create(1_000_000n)).rejects.toThrow(/0\.00203928 SOL/);
  });
  it("keeps one person's sends away from another", async () => {
    const { id } = await create(1_000_000n);
    const [other] = await db()`insert into users default values returning id`;
    await db()`insert into wallets (user_id, chain, wallet_type, address) values (${other.id}, 'solana', 'everkeep', ${Keypair.generate().publicKey.toBase58()})`;
    await expect(buildSend(other.id, id)).rejects.toThrow(/couldn't find/);
    await expect(submitSend(other.id, id, "signed")).rejects.toThrow();
  });
  it("says so when the fee wallet is empty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await create(1_000_000n);
    chain.fees = 0n;
    await expect(buildSend(userId, id)).rejects.toThrow(/paused/);
  });
});
