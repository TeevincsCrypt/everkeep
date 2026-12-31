import { expect, it } from "vitest";
import { cleanAccent, compact, fromBase, gotWorse, inkOn, percent, price, toBase } from "@/lib/terminal";

it("turns typed amounts into exact base units", () => {
  expect(toBase("1.5", 6)).toBe(1_500_000n);
  expect(toBase(".5", 2)).toBe(50n);
  expect(toBase("123456789012345678.123456789", 9)).toBe(123456789012345678123456789n);
  for (const bad of ["", ".", "1.234", "-1", "1e5", "abc", "1.2.3"]) expect(toBase(bad, 2)).toBeNull();
  for (const [v, d] of [[0n, 6], [1n, 9], [1_500_000n, 6], [42n, 0]] as const) expect(toBase(fromBase(v, d), d)).toBe(v);
});
it("stops a trade that got worse after the person agreed", () => {
  const agreed = { amountOut: "1000", minAmountOut: "990" };
  expect(gotWorse(agreed, { amountOut: "1000", minAmountOut: "985" })).toBe(false);
  expect(gotWorse(agreed, { amountOut: "1000", minAmountOut: "980" })).toBe(true);
});
it("keeps tiny prices readable and unknown ones honest", () => {
  expect(price(0.0000020043539)).toBe("$0.000002004");
  expect(price(63.9315)).toBe("$63.932");
  expect([price(null), compact(undefined), percent(null)]).toEqual(["–", "–", "–"]);
  expect(percent(-14.1)).toBe("−14.10%");
});
it("only accepts a real colour and keeps button text legible", () => {
  expect(cleanAccent("red;background:url(x)")).toBe("#8fe6ca");
  expect([inkOn("#8fe6ca"), inkOn("#102a6b")]).toEqual(["#06130e", "#ffffff"]);
});
