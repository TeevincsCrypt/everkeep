import { expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({ fees: 0n }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/http", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/cctp", () => ({ transferTerms: async () => ({ fast: true, minFinality: 1000, fee: 1300n, maxFee: 1560n }) }));
vi.mock("@/server/solana", () => ({ relayerLamports: async () => chain.fees }));
vi.mock("@/server/db", () => ({ db: () => async (q: TemplateStringsArray) => (q.join("").includes("from wallets") ? [{ chain: "solana", address: "x" }] : []) }));
import { quoteTransfer } from "@/server/transfers";

it("won't start a transfer the fee wallet can't finish", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  chain.fees = 19_999_999n;
  await expect(quoteTransfer("u", 10_000_000n)).rejects.toThrow(/paused/);
  chain.fees = 21_000_000n; // enough to deliver, not enough to also give SOL away
  expect((await quoteTransfer("u", 10_000_000n)).sponsoredLamports).toBe(0n);
  chain.fees = 1_000_000_000n;
  expect((await quoteTransfer("u", 10_000_000n)).sponsoredLamports).toBe(5_000_000n);
});
