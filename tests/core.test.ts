import { describe, expect, it } from "vitest";
import { matchMerchant, suggestAsset } from "@/lib/merchants";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";
import { computeRoundup } from "@/lib/roundup";

const on = { enabled: true, roundTo: 1_000_000n, minPurchase: 0n };

describe("money", () => {
  it("parses without floats", () => {
    expect(parseUsd("0.1")).toBe(100_000n);
    expect(parseUsd("200")).toBe(200_000_000n);
    for (const bad of ["", "-1", "1e3", "1.0000001", "abc", "1,000", "."]) expect(parseUsd(bad)).toBeNull();
  });
  it("formats, rounding down", () => {
    expect(formatUsd(1_234_999_999n)).toBe("$1,234.99");
    expect(formatUsd(-500_000n)).toBe("-$0.50");
    expect(toDecimal(1_500_000n)).toBe("1.5");
  });
});

describe("round-ups", () => {
  it("rounds $8.40 to $9", () => expect(computeRoundup(8_400_000n, on)).toEqual({ rounded: 9_000_000n, change: 600_000n }));
  it("rounds to $5", () => expect(computeRoundup(8_400_000n, { ...on, roundTo: 5_000_000n })?.change).toBe(1_600_000n));
  it("gives nothing for whole dollars, paused, small or zero", () => {
    expect(computeRoundup(9_000_000n, on)).toBeNull();
    expect(computeRoundup(8_400_000n, { ...on, enabled: false })).toBeNull();
    expect(computeRoundup(8_400_000n, { ...on, minPurchase: 10_000_000n })).toBeNull();
    expect(computeRoundup(0n, on)).toBeNull();
  });
});

describe("merchants", () => {
  it("matches real descriptors", () => {
    expect(matchMerchant("APPLE.COM/BILL")?.ticker).toBe("AAPL");
    expect(matchMerchant("AMZN Mktp US*2K4")?.ticker).toBe("AMZN");
    expect(matchMerchant("APPLEBEES 1234")).toBeNull();
    expect(matchMerchant("Corner Cafe")).toBeNull();
  });
  it("falls back to preference, then nothing", () => {
    expect(suggestAsset("Apple Store", ["AAPL"], ["TSLA"])).toEqual({ ticker: "AAPL", reason: "merchant" });
    expect(suggestAsset("Apple Store", ["TSLA"], ["TSLA"])).toEqual({ ticker: "TSLA", reason: "preference" });
    expect(suggestAsset("Corner Cafe", ["AAPL"], [])).toBeNull();
  });
});
