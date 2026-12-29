export type RoundupSettings = {
  enabled: boolean;
  roundTo: bigint;
  minPurchase: bigint;
};

/** Spare change for a settled purchase, or null when the purchase earns none. */
export function computeRoundup(amount: bigint, s: RoundupSettings) {
  if (!s.enabled || amount <= 0n || amount < s.minPurchase) return null;
  const rounded = ((amount + s.roundTo - 1n) / s.roundTo) * s.roundTo;
  if (rounded === amount) return null;
  return { rounded, change: rounded - amount };
}
