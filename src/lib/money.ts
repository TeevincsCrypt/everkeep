/** USDC and USD amounts are bigint micros (6 decimals). Never use floats for money. */
export const USD = 1_000_000n;

/** Parse a plain decimal string ("12.34") into micros. Returns null if it isn't one. */
export function parseUsd(input: string): bigint | null {
  const m = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(input.trim());
  if (!m) return null;
  return BigInt(m[1]) * USD + BigInt((m[2] ?? "").padEnd(6, "0"));
}

/** Format micros as dollars. Rounds down, so a balance is never overstated. */
export function formatUsd(micros: bigint | string, symbol = "$"): string {
  const v = BigInt(micros);
  const abs = v < 0n ? -v : v;
  const cents = ((abs % USD) / 10_000n).toString().padStart(2, "0");
  return `${v < 0n ? "-" : ""}${symbol}${(abs / USD).toLocaleString("en-US")}.${cents}`;
}

/** Micros to a plain decimal string with trailing zeros removed. */
export function toDecimal(micros: bigint, decimals = 6): string {
  const s = micros.toString().padStart(decimals + 1, "0");
  const frac = s.slice(-decimals).replace(/0+$/, "");
  return frac ? `${s.slice(0, -decimals)}.${frac}` : s.slice(0, -decimals);
}
