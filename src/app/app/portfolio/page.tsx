"use client";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Empty, Page, Section } from "@/components/ui";
import { formatUsd } from "@/lib/money";
import { summarize } from "@/lib/types";

export default function Portfolio() {
  const { data } = useOverview();
  const items = activityItems({ ...data, transfers: [], sponsorships: [], cardTransactions: [], roundups: [], allocations: [] });
  return (
    <Page title="Investments" intro="Tokenized stocks bought with your spare change, held in your own Solana wallet.">
      <p className="text-muted">Invested, at cost</p><p className="tnum mt-1 text-[44px] leading-none font-semibold">{formatUsd(summarize(data).invested)}</p>
      <Section title="History">{items.length ? <ActivityList items={items} /> : <Empty title="No investments yet">When your Change Vault reaches your goal, you can choose a company and approve the purchase here.</Empty>}</Section>
    </Page>
  );
}
