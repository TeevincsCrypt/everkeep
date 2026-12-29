"use client";
import Link from "next/link";
import { ArrowDownToLine, ChartNoAxesColumn, CreditCard, SlidersHorizontal } from "lucide-react";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { SplitBar } from "@/components/split-bar";
import { ButtonLink, Empty, Notice, Page, Section } from "@/components/ui";
import { formatUsd, toDecimal } from "@/lib/money";
import { summarize } from "@/lib/types";

const actions = [
  { href: "/app/add", label: "Add money", icon: ArrowDownToLine }, { href: "/app/allocate", label: "Allocate", icon: SlidersHorizontal },
  { href: "/app/card", label: "Manage card", icon: CreditCard }, { href: "/app/portfolio", label: "Investments", icon: ChartNoAxesColumn },
];

export default function Home() {
  const { data } = useOverview();
  const s = summarize(data);
  const l = data.ledger;
  const items = activityItems(data);
  const moving = data.transfers.find((t) => ["burn_submitted", "awaiting_attestation", "minting"].includes(t.status));
  return (
    <Page title="Your money">
      <div className="space-y-4">
        {moving && <Notice tone="wait">{formatUsd(moving.amount)} is on its way from Base. <Link className="font-semibold underline underline-offset-2" href={`/app/add/${moving.id}`}>See progress</Link></Notice>}
        {s.shortfall > 0n && <Notice tone="wait">Your wallet holds {formatUsd(s.shortfall)} less than you&apos;ve set aside, usually because USDC was sent out from another app. <Link className="font-semibold underline underline-offset-2" href="/app/allocate">Adjust your allocations</Link></Notice>}
        <section className="rounded-card bg-pine p-6 text-paper sm:p-8" aria-label="Balance">
          <p className="text-mint/80">Total Everkeep balance</p>
          <p className="tnum mt-1 text-[44px] leading-none font-semibold tracking-tight sm:text-[56px]">{s.total === null ? "Unavailable" : formatUsd(s.total)}</p>
          {s.total === null && <p className="mt-3 text-mint/80">We can&apos;t read your Solana wallet right now. Your money is safe there.</p>}
          <div className="mt-8">
            <SplitBar onDark parts={[
              { label: "Spending", amount: BigInt(l.spending) + BigInt(l.card_transit), color: "#d9efdf" }, { label: "Virtual card", amount: s.card, color: "#8fd3ab" },
              { label: "Investing", amount: BigInt(l.investment), color: "#5fc48d" }, { label: "Change Vault", amount: BigInt(l.change) + BigInt(l.invest_transit), color: "#e9c46a" },
              { label: "Invested, at cost", amount: s.invested, color: "#b7a5e0" }, { label: "Not allocated", amount: s.unallocated ?? 0n, color: "#7f958b" },
            ]} />
          </div>
        </section>
      </div>
      <nav aria-label="Quick actions" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {actions.map((a) => <Link key={a.href} href={a.href} className="flex min-h-14 items-center gap-3 rounded-[10px] bg-surface px-4 text-[15px] font-semibold transition-colors hover:bg-mint"><a.icon className="size-[18px] text-leaf" aria-hidden />{a.label}</Link>)}
      </nav>
      {data.wallet && <p className="mt-4 text-sm text-muted">Network fee balance: {toDecimal(BigInt(data.wallet.lamports), 9)} SOL{data.sponsorships.some((x) => x.status === "confirmed") && ", sponsored by Everkeep"}.</p>}
      <Section title="Recent activity" action={items.length > 6 && <Link href="/app/activity" className="text-[15px] font-semibold text-leaf-dark underline-offset-4 hover:underline">See all</Link>}>
        {items.length ? <ActivityList items={items.slice(0, 6)} />
          : <Empty title="Start by bringing over some USDC" action={<ButtonLink href="/app/add">Add money</ButtonLink>}>Move USDC from Base to your Solana wallet. Your transfers, purchases and spare change will show up here.</Empty>}
      </Section>
    </Page>
  );
}
