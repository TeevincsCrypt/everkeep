"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { network, solanaTxUrl } from "@/lib/chains";
import { formatUsd, toDecimal } from "@/lib/money";
import type { Overview, Transfer } from "@/lib/types";
import { Pill, shortAddress, type Tone, when } from "./ui";

export const transferStatus: Record<Transfer["status"], [string, Tone]> = {
  awaiting_signature: ["Not sent", "plain"], burn_submitted: ["Confirming", "wait"], awaiting_attestation: ["Verifying", "wait"],
  minting: ["Arriving on Solana", "wait"], completed: ["Completed", "good"], failed: ["Failed", "bad"],
};
const paymentStatus: Record<string, [string, Tone]> = { sending: ["Sending", "wait"], paid: ["Processing", "wait"], completed: ["Completed", "good"], needs_review: ["Under review", "bad"] };
const simple: Record<string, [string, Tone]> = {
  pending: ["Pending", "wait"], settled: ["Completed", "good"], declined: ["Declined", "bad"], reversed: ["Reversed", "plain"],
  saved: ["Saved", "good"], unfunded: ["Waiting for reserve", "wait"], kept_after_refund: ["Kept", "good"],
  submitted: ["Processing", "wait"], confirmed: ["Completed", "good"], completed: ["Completed", "good"], failed: ["Failed", "bad"], awaiting_approval: ["Needs approval", "wait"],
};
export const statusOf = (s: string): [string, Tone] => simple[s] ?? [s.replaceAll("_", " "), "plain"];

export type Item = { id: string; at: string; type: "transfer" | "card" | "vault" | "invest" | "wallet"; title: string; detail?: string; amount: string; status: [string, Tone]; href?: string; proof?: string };

export function activityItems(o: Overview): Item[] {
  const items: Item[] = [
    ...o.transfers.map((t): Item => ({ id: t.id, at: t.created_at, type: "transfer", title: `${network(t.source_chain).name} to Solana`, amount: `+${formatUsd(t.received_amount ?? t.amount)}`, status: transferStatus[t.status], href: `/app/add/${t.id}`, proof: t.mint_tx ? solanaTxUrl(t.mint_tx) : undefined })),
    ...o.sponsorships.map((s): Item => ({ id: s.id, at: s.created_at, type: "wallet", title: "Network fees from Everkeep", amount: `+${toDecimal(BigInt(s.lamports), 9)} SOL`, status: statusOf(s.status), proof: s.signature ? solanaTxUrl(s.signature) : undefined })),
    ...o.cardTransactions.map((t): Item => ({ id: t.id, at: t.occurred_at, type: "card", title: t.merchant ?? "Card purchase", detail: t.kind === "purchase" ? undefined : t.kind === "refund" ? "Refund" : "Reversal", amount: t.amount === null ? `${t.original_amount ?? ""} ${t.currency}` : `${t.kind === "purchase" ? "-" : "+"}${formatUsd(t.amount)}`, status: statusOf(t.status) })),
    ...o.cardPayments.filter((p) => !["awaiting_payment", "expired"].includes(p.status)).map((p): Item => ({ id: p.id, at: p.created_at, type: "card", title: p.purpose === "card" ? "New virtual card" : "Card top-up", detail: p.livemode ? undefined : "Test", amount: formatUsd(p.pay_amount), status: paymentStatus[p.status] ?? [p.status, "plain"], proof: p.signature ? solanaTxUrl(p.signature) : undefined })),
    ...o.roundups.map((r): Item => ({ id: r.id, at: r.created_at, type: "vault", title: "Spare change", detail: r.merchant ? `From ${r.merchant}` : undefined, amount: `+${formatUsd(r.roundup_amount)}`, status: statusOf(r.status) })),
    ...o.investments.map((i): Item => ({ id: i.id, at: i.created_at, type: "invest", title: i.status === "completed" ? `Bought ${i.asset}` : `Buying ${i.asset}`, detail: i.source === "change" ? "From your Change Vault" : "From money set aside for investing", amount: formatUsd(i.amount), status: statusOf(i.status), proof: i.transaction_hash ? solanaTxUrl(i.transaction_hash) : undefined })),
    ...o.sends.map((s): Item => ({ id: s.id, at: s.created_at, type: "wallet", title: `Sent to ${shortAddress(s.destination)}`, amount: s.status === "failed" ? formatUsd(s.amount) : `-${formatUsd(s.amount)}`, status: s.status === "sending" ? ["Sending", "wait"] : statusOf(s.status), proof: s.status === "completed" ? solanaTxUrl(s.signature) : undefined })),
    ...o.allocations.map((a): Item => ({ id: a.id, at: a.created_at, type: "wallet", title: `${a.kind === "allocate_in" ? "Set aside for" : "Released from"} ${a.account === "spending" ? "spending" : "investing"}`, amount: formatUsd(a.amount), status: ["Completed", "good"] })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function ActivityList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-y divide-line rounded-card bg-white px-5 py-2 sm:px-7">
      {items.map((i) => {
        const title: ReactNode = i.href ? <Link href={i.href} className="font-medium underline-offset-4 hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>;
        return (
          <li key={i.id} className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="truncate">{title}</p>
              <p className="mt-0.5 text-sm text-muted">{i.detail ? `${i.detail}, ` : ""}{when(i.at)}{i.proof && <> · <a href={i.proof} target="_blank" rel="noreferrer" className="underline underline-offset-2">Receipt</a></>}</p>
            </div>
            <div className="shrink-0 text-right"><p className="tnum font-medium">{i.amount}</p><p className="mt-1"><Pill tone={i.status[1]}>{i.status[0]}</Pill></p></div>
          </li>
        );
      })}
    </ul>
  );
}
