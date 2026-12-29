import { parseUsd } from "./money";

/** One row of Vibed's GET /cards/{id}/transactions. */
export type VibedTransaction = { id: string; type?: string; description?: string | null; amount_usd?: number | null; status?: string | null; decline_reason?: string | null; date?: string | null };
export type NormalTransaction = {
  reference: string; originalReference: string | null; kind: "purchase" | "refund"; status: "pending" | "settled" | "declined" | "reversed";
  merchant: string | null; amount: bigint | null; currency: "USD"; occurredAt: Date | undefined;
};

export const usdFromNumber = (n: number) => parseUsd(Math.abs(n).toFixed(6));

function statusOf(t: VibedTransaction): NormalTransaction["status"] {
  const s = (t.status ?? "").toLowerCase();
  if (t.decline_reason || /declin|fail|reject/.test(s)) return "declined";
  if (/revers|void|cancel/.test(s)) return "reversed";
  // Anything unfamiliar is treated as pending, which never creates a round-up.
  return /^(success|succeeded|completed|settled|approved)$/.test(s) ? "settled" : "pending";
}

/**
 * Purchases are negative, refunds positive. Vibed doesn't say which purchase a refund belongs to, so it is
 * linked only when merchant and full amount match an earlier purchase. Top-ups are not card spending.
 */
export function normalizeTransactions(cardId: string, rows: VibedTransaction[]): NormalTransaction[] {
  const spending = rows.filter((r) => r.id && typeof r.amount_usd === "number" && !/top.?up|deposit/i.test(r.type ?? "") && !(r.amount_usd > 0 && /top.?up|card load|deposit/i.test(r.description ?? "")));
  const time = (r: VibedTransaction) => { const t = Date.parse(r.date ?? ""); return Number.isNaN(t) ? 0 : t; };
  const out = [...spending].sort((a, b) => time(a) - time(b)).map((r): NormalTransaction => ({
    reference: `vibed:${cardId}:${r.id}`, originalReference: null, status: statusOf(r),
    // A declined payment may be reported unsigned, and is never a refund.
    kind: r.amount_usd! > 0 && statusOf(r) !== "declined" && !/purchase|payment/i.test(r.type ?? "") ? "refund" : "purchase",
    merchant: r.description?.trim() || null, amount: usdFromNumber(r.amount_usd!), currency: "USD", occurredAt: time(r) ? new Date(time(r)) : undefined,
  }));
  const used = new Set<string>();
  out.forEach((r, i) => {
    if (r.kind !== "refund") return;
    const match = out.slice(0, i).reverse().find((p) => p.kind === "purchase" && p.status === "settled" && !used.has(p.reference) && p.amount === r.amount && p.merchant?.toLowerCase() === r.merchant?.toLowerCase());
    if (match) { used.add(match.reference); r.originalReference = match.reference; }
  });
  return out;
}
