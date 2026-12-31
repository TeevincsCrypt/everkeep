"use client";
import { useState } from "react";
import { ActivityList, activityItems, type Item } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Empty, Page } from "@/components/ui";

const filters: [string, Item["type"] | null][] = [["All", null], ["Transfers", "transfer"], ["Card", "card"], ["Change", "vault"], ["Investments", "invest"], ["Wallet", "wallet"]];

export default function Activity() {
  const { data } = useOverview();
  const [filter, setFilter] = useState<Item["type"] | null>(null);
  const items = activityItems(data).filter((i) => !filter || i.type === filter);
  return (
    <Page title={<i className="it">Activity</i>} intro="Everything that has happened with your money. Receipts open the public Solana record.">
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter activity">
        {filters.map(([label, v]) => <button key={label} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)} className="min-h-11 rounded-full bg-white px-5 text-[15px] font-medium text-muted aria-pressed:bg-pine aria-pressed:text-paper">{label}</button>)}
      </div>
      {items.length ? <ActivityList items={items} /> : <Empty title="Nothing here yet">When this kind of activity happens, you&apos;ll see it here with its status.</Empty>}
    </Page>
  );
}
