import "server-only";
import { isMainnet } from "@/lib/chains";

export function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new NotConfigured(name);
  return v;
}

/** Thrown when a feature's credential hasn't been set. Surfaces as a clear 503, never as fake data. */
export class NotConfigured extends Error {
  constructor(public variable: string) {
    super(`${variable} is not configured`);
  }
}
const int = (name: string, fallback: number) => {
  const n = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${name} must be a whole number`);
  return n;
};
export const sponsorship = () => ({
  lamports: BigInt(int("SPONSORSHIP_LAMPORTS", 5_000_000)),
  minTransfer: BigInt(int("SPONSORSHIP_MIN_TRANSFER_MICROS", isMainnet ? 10_000_000 : 5_000_000)),
  dailyLimit: int("SPONSORSHIP_DAILY_LIMIT", isMainnet ? 20 : 100),
});

/** The most one transfer or card payment can be, so an early mistake stays small. */
export const maxPayment = () => BigInt(int("MAX_PAYMENT_MICROS", isMainnet ? 500_000_000 : 100_000_000_000));
/** Kept back in the fee wallet, so a transfer that has left Base can always be delivered. */
export const feeReserve = 20_000_000n;
