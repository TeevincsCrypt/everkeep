"use client";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpRight, ChartNoAxesColumn, CreditCard, SlidersHorizontal } from "lucide-react";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Streams } from "@/components/art";
import { SplitBar } from "@/components/split-bar";
import { ButtonLink, Empty, Notice, Page, Section } from "@/components/ui";
import { network } from "@/lib/chains";
import { formatUsd, toDecimal } from "@/lib/money";
import { summarize } from "@/lib/types";

const actions = [
  { href: "/app/add", label: "Add money", icon: ArrowDownToLine }, { href: "/app/send", label: "Send money", icon: ArrowUpRight },
  { href: "/app/allocate", label: "Allocate", icon: SlidersHorizontal },
  { href: "/app/card", label: "Manage card", icon: CreditCard }, { href: "/app/portfolio", label: "Investments", icon: ChartNoAxesColumn },
];

export default function Home() {
  const { data } = useOverview();
  const s = summarize(data);
  const l = data.ledger;
  const items = activityItems(data);
  const moving = data.transfers.find((t) => ["burn_submitted", "awaiting_attestation", "minting"].includes(t.status));
  return (
    <Page title={<>Your <i className="it">money</i></>}>
      <div className="space-y-4">
        {moving && <Notice tone="wait">{formatUsd(moving.amount)} is on its way from {network(moving.source_chain).name}. <Link className="font-semibold underline underline-offset-2" href={`/app/add/${moving.id}`}>See progress</Link></Notice>}
        {s.shortfall > 0n && l.send_transit === "0" && <Notice tone="wait">Your wallet holds {formatUsd(s.shortfall)} less than you&apos;ve set aside, usually because USDC was sent out from another app. <Link className="font-semibold underline underline-offset-2" href="/app/allocate">Adjust your allocations</Link></Notice>}
        <section className="relative overflow-hidden rounded-card bg-[linear-gradient(120deg,#06130e,#0f4a33_60%,#1b7a4b)] text-white" aria-label="Balance"><div className="absolute inset-x-0 top-0 h-56 opacity-70 [mask-image:linear-gradient(to_bottom,#000_40%,transparent),linear-gradient(to_right,transparent_25%,#000_60%)] [mask-composite:intersect]"><Streams /></div><div className="relative p-6 sm:p-9">
          <p className="text-mint/80">Total Everkeep balance</p>
          <p className="tnum mt-1 text-[48px] leading-none font-medium tracking-tight sm:text-[76px]">{s.total === null ? "Unavailable" : formatUsd(s.total)}</p>
          {s.total === null && <p className="mt-3 text-mint/80">We can&apos;t read your Solana wallet right now. Your money is safe there.</p>}
          <div className="mt-14">
            <SplitBar onDark parts={[
              { label: "Spending", amount: BigInt(l.spending) + BigInt(l.card_transit), color: "#d9efdf" }, { label: "Virtual card", amount: s.card, color: "#8fd3ab" },
              { label: "Investing", amount: BigInt(l.investment), color: "#5fc48d" }, { label: "Change Vault", amount: BigInt(l.change), color: "#e9c46a" },
              { label: "Invested, at cost", amount: s.invested, color: "#b7a5e0" }, { label: "Not allocated", amount: s.unallocated, color: "#7f958b" },
              ...(l.invest_transit === "0" ? [] : [{ label: "Being invested", amount: BigInt(l.invest_transit), color: "#c9b8f0" }]),
              ...(l.send_transit === "0" ? [] : [{ label: "Being sent", amount: BigInt(l.send_transit), color: "#e0a899" }]),
            ]} />
          </div>
        </div></section>
      </div>
      <nav aria-label="Quick actions" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5 [&>:first-child]:col-span-2 lg:[&>:first-child]:col-span-1">
        {actions.map((a) => <Link key={a.href} href={a.href} className="flex min-h-14 items-center gap-3 rounded-[20px] bg-white p-3 text-[15px] font-semibold transition-colors hover:bg-mint"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-leaf-dark"><a.icon className="size-[18px]" aria-hidden /></span>{a.label}</Link>)}
      </nav>
      {data.wallet && <p className="mt-4 text-sm text-muted">Network fee balance: {toDecimal(BigInt(data.wallet.lamports), 9)} SOL{data.sponsorships.some((x) => x.status === "confirmed") && ", sponsored by Everkeep"}.</p>}
      <Section title="Recent activity" action={items.length > 6 && <Link href="/app/activity" className="text-[15px] font-semibold text-leaf-dark underline-offset-4 hover:underline">See all</Link>}>
        {items.length ? <ActivityList items={items.slice(0, 6)} />
          : <Empty title="Start by bringing over some USDC" action={<ButtonLink href="/app/add">Add money</ButtonLink>}>Move USDC from Ethereum, Base, Arbitrum and more to your Solana wallet. Your transfers, purchases and spare change will show up here.</Empty>}
      </Section>
    </Page>
  );
}
