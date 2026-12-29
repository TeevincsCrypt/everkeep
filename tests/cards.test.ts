import { createHmac } from "node:crypto";
import { Keypair, TransactionMessage, SystemProgram, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import { normalizeTransactions } from "@/lib/card-transactions";
import { checkSigned } from "@/server/solana";
import { tickerOf } from "@/server/stocks";
import { validSignature } from "@/server/vibed";

vi.mock("server-only", () => ({}));

describe("Vibed transactions", () => {
  const rows = [
    { id: "5", description: "Apple Store", amount_usd: 8.4, status: "success", date: "2026-12-29T12:00:00Z" },
    { id: "4", description: "Top-up", amount_usd: 50, status: "success", date: "2026-12-29T09:00:00Z" },
    { id: "3", description: "CAFE", amount_usd: -3.1, status: "declined", decline_reason: "INSUFFICIENT_FUNDS", date: "2026-12-29T11:00:00Z" },
    { id: "2", description: "Apple Store", amount_usd: -8.4, status: "success", date: "2026-12-29T10:00:00Z" },
    { id: "6", description: "Shop", amount_usd: -1, status: "mystery", date: "2026-12-29T13:00:00Z" },
  ];
  it("classifies purchases, refunds, declines and top-ups", () => {
    const out = Object.fromEntries(normalizeTransactions("c", rows).map((t) => [t.reference, t]));
    expect(Object.keys(out)).toHaveLength(4);
    expect(out["vibed:c:2"]).toMatchObject({ kind: "purchase", status: "settled", amount: 8_400_000n });
    expect(out["vibed:c:5"]).toMatchObject({ kind: "refund", originalReference: "vibed:c:2" });
    expect(out["vibed:c:3"].status).toBe("declined");
    expect(out["vibed:c:6"].status).toBe("pending");
  });
  it("doesn't guess for partial refunds", () => {
    const [, r] = normalizeTransactions("c", [rows[3], { ...rows[0], amount_usd: 2 }]);
    expect(r).toMatchObject({ kind: "refund", originalReference: null });
  });
  it("reads tickers across issuers", () => expect(["AAPLx", "NVDAon", "TSLA"].map(tickerOf)).toEqual(["AAPL", "NVDA", "TSLA"]));
});

describe("webhook signatures", () => {
  const raw = Buffer.from('{"id":"evt_1"}');
  const good = createHmac("sha256", "s3cret").update(raw).digest("hex");
  it("accepts only the right signature over the exact bytes", () => {
    expect(validSignature(raw, good, "s3cret")).toBe(true);
    expect(validSignature(Buffer.from('{"id": "evt_1"}'), good, "s3cret")).toBe(false);
    expect(validSignature(raw, good, "other")).toBe(false);
    for (const bad of [null, "", "00", good.slice(2), `sha256=${good}`]) expect(validSignature(raw, bad, "s3cret")).toBe(false);
  });
});

describe("user-signed transactions", () => {
  const user = Keypair.generate(), payer = Keypair.generate();
  const make = (lamports: number) => new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: payer.publicKey, lamports })] }).compileToV0Message();
  const enc = (t: VersionedTransaction) => Buffer.from(t.serialize()).toString("base64");
  it("rejects altered, unsigned or wrongly signed messages", () => {
    const m = make(1), expected = Buffer.from(m.serialize()).toString("base64"), owner = user.publicKey.toBase58();
    const ok = new VersionedTransaction(m); ok.sign([user]);
    expect(checkSigned(enc(ok), expected, owner)).not.toBeNull();
    const changed = new VersionedTransaction(make(2)); changed.sign([user]);
    expect(checkSigned(enc(changed), expected, owner)).toBeNull();
    expect(checkSigned(enc(new VersionedTransaction(m)), expected, owner)).toBeNull();
    expect(checkSigned("garbage", expected, owner)).toBeNull();
  });
});
