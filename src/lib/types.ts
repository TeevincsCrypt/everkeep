/** Shapes returned by /api/me. Money arrives as strings of micros (USDC) or lamports (SOL). */
export type Transfer = { id: string; source_chain: string; status: "awaiting_signature" | "burn_submitted" | "awaiting_attestation" | "minting" | "completed" | "failed"; amount: string; received_amount: string | null; burn_tx: string | null; mint_tx: string | null; error: string | null; created_at: string; completed_at: string | null };
export type Sponsorship = { id: string; status: string; lamports: string; signature: string | null; created_at: string };
export type Card = { id: string; last_four: string | null; status: string; provider_balance: string | null; frozen: boolean; activation_pending: boolean; livemode: boolean; synced_at: string | null };
export type CardPayment = { id: string; purpose: "card" | "topup"; amount: string; pay_amount: string; partner_fee: string | null; status: "awaiting_payment" | "sending" | "paid" | "completed" | "expired" | "needs_review"; livemode: boolean; signature: string | null; error: string | null; expires_at: string | null; created_at: string };
export type CardTransaction = { id: string; kind: "purchase" | "refund" | "reversal"; status: string; merchant: string | null; amount: string | null; currency: string; original_amount: string | null; occurred_at: string };
export type Roundup = { id: string; original_amount: string; rounded_amount: string; roundup_amount: string; status: "saved" | "unfunded" | "reversed" | "kept_after_refund"; suggested_company: string | null; created_at: string; merchant: string | null; provider_reference: string };
export type Investment = { id: string; provider: string; asset: string; asset_mint: string; amount: string; source: "change" | "investment"; token_quantity: string | null; token_decimals: number | null; status: string; transaction_hash: string | null; error: string | null; created_at: string };
export type Send = { id: string; source: string; destination: string; amount: string; status: "sending" | "completed" | "failed"; signature: string; error: string | null; created_at: string };
export type Overview = {
  evmAddress: string | null; solanaAddress: string | null; solanaWalletType: "everkeep" | "external" | null;
  wallet: { usdc: string; lamports: string } | null;
  ledger: { spending: string; investment: string; change: string; card_transit: string; invest_transit: string; send_transit: string };
  transfers: Transfer[]; sponsorships: Sponsorship[]; cards: Card[]; cardTransactions: CardTransaction[]; roundups: Roundup[]; investments: Investment[]; cardPayments: CardPayment[]; sends: Send[];
  preferences: { roundups_enabled: boolean; round_to: string; min_purchase: string; mode: "invest" | "save"; investment_threshold: string; selected_assets: string[] } | null;
  allocations: { id: string; kind: string; created_at: string; amount: string; account: string }[];
  notifications: { id: string; title: string; body: string | null; created_at: string; read_at: string | null }[];
  vault: { total: string; unfunded: string };
  capabilities: { money: boolean; cards: boolean; investing: boolean };
};
export function summarize(o: Overview) {
  const n = (s: string | null | undefined) => BigInt(s ?? 0);
  const l = o.ledger;
  const earmarked = n(l.spending) + n(l.investment) + n(l.change) + n(l.card_transit) + n(l.invest_transit) + n(l.send_transit);
  const free = o.wallet ? n(o.wallet.usdc) - earmarked : null;
  const card = o.cards.filter((c) => c.status !== "failed").reduce((a, c) => a + n(c.provider_balance), 0n);
  const invested = o.investments.filter((i) => i.status === "completed").reduce((a, i) => a + n(i.amount), 0n);
  return { earmarked, card, invested, unallocated: free === null ? null : free > 0n ? free : 0n, shortfall: free !== null && free < 0n ? -free : 0n, total: o.wallet ? n(o.wallet.usdc) + card + invested : null };
}
