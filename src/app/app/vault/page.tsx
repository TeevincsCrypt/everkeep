"use client";
import Link from "next/link";
import { useState } from "react";
import { statusOf } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Button, ButtonLink, Empty, Field, Notice, Page, Pill, Section, when } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { formatUsd, toDecimal } from "@/lib/money";
import { summarize } from "@/lib/types";

export default function Vault() {
  const { data } = useOverview();
  const s = summarize(data);
  const change = BigInt(data.ledger.change);
  const goal = BigInt(data.preferences?.investment_threshold ?? "25000000");
  const saving = data.preferences?.mode === "save";
  const pct = Number((change * 100n) / goal);
  const ready = change >= goal && !saving;
  return (
    <Page title={<>Change <i className="it">Vault</i></>} intro="Round up card purchases and keep the difference for investing.">
      <section className="grid gap-8 rounded-card bg-[linear-gradient(120deg,#06130e,#0f4a33_60%,#1b7a4b)] p-6 text-white sm:p-8 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div>
          <p className="text-mint/80">Available change</p>
          <p className="tnum mt-1 text-[56px] leading-none font-medium tracking-tight">{formatUsd(change)}</p>
          {!saving && (
            <div className="mt-7">
              <div className="h-3 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={Math.min(pct, 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to your next investment"><div className="h-full rounded-full bg-[#f0c75e]" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
              <p className="mt-2.5 text-mint/80">{ready ? "You've reached your goal. Nothing is bought until you approve it." : `${formatUsd(goal - change)} to go until your ${formatUsd(goal)} goal`}</p>
            </div>
          )}
          {ready && <div className="mt-5"><ButtonLink look="soft" href="/app/portfolio">Review an investment</ButtonLink></div>}
        </div>
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-5 md:border-l md:border-white/15 md:pl-8">
          {[["Total saved", formatUsd(data.vault.total)], ["Pending", formatUsd(data.vault.unfunded)], ["Invested", formatUsd(s.invested)], ["Reserve left", formatUsd(data.ledger.investment)]].map(([k, v]) => <div key={k}><dt className="text-sm text-mint/80">{k}</dt><dd className="tnum mt-0.5 text-xl font-semibold">{v}</dd></div>)}
        </dl>
      </section>
      {BigInt(data.vault.unfunded) > 0n && <div className="mt-4"><Notice tone="wait">{formatUsd(data.vault.unfunded)} of round-ups are waiting because your investing reserve ran out. <Link href="/app/allocate" className="font-semibold underline underline-offset-2">Add to the reserve</Link></Notice></div>}
      <Section title="Round-ups">
        {data.roundups.length === 0 ? <Empty title="No change yet">When a card purchase completes, say {formatUsd(8_400_000n)}, we round it up to {formatUsd(9_000_000n)} and move {formatUsd(600_000n)} from your investing reserve into this vault.</Empty> : (
          <ul className="divide-y divide-line rounded-card bg-white px-5 py-2 sm:px-7">
            {data.roundups.map((r) => {
              const [label, tone] = statusOf(r.status);
              return (
                <li key={r.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0"><p className="truncate font-medium">{r.merchant ?? "Card purchase"}</p><p className="tnum mt-0.5 text-sm text-muted">{formatUsd(r.original_amount)} rounded to {formatUsd(r.rounded_amount)}, {when(r.created_at)}</p><p className="mt-0.5 truncate text-[13px] text-muted">Reference {r.provider_reference}</p></div>
                  <div className="shrink-0 text-right"><p className="tnum font-semibold">+{formatUsd(r.roundup_amount)}</p><p className="mt-1"><Pill tone={tone}>{label}</Pill></p></div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="Round-up settings"><Settings /></Section>
    </Page>
  );
}

function Settings() {
  const { data, refresh } = useOverview();
  const p = data.preferences;
  const [on, setOn] = useState(p?.roundups_enabled ?? true);
  const [to, setTo] = useState(p?.round_to === "5000000" ? "5" : "1");
  const [min, setMin] = useState(toDecimal(BigInt(p?.min_purchase ?? 0)));
  const [mode, setMode] = useState<"invest" | "save">(p?.mode ?? "invest");
  const [goal, setGoal] = useState(toDecimal(BigInt(p?.investment_threshold ?? 25_000_000)));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const select = "h-12 w-full rounded-field bg-white px-3 text-base ring-1 ring-inset ring-line";
  return (
    <form className="space-y-5 rounded-card bg-white p-5 sm:p-7" onChange={() => setMsg(null)} onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        await api("/preferences", { method: "PUT", body: { roundupsEnabled: on, roundTo: to, minPurchase: min, mode, threshold: goal, assets: p?.selected_assets ?? [] } });
        await refresh();
        setMsg({ tone: "good", text: "Saved. This applies to new purchases." });
      } catch (x) { setMsg({ tone: "bad", text: explain(x) }); }
      setBusy(false);
    }}>
      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-field bg-surface px-4"><span className="font-semibold">Round up my purchases</span><input type="checkbox" className="size-5 accent-leaf" checked={on} onChange={(e) => setOn(e.target.checked)} /></label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-[15px] font-medium">Round up to the next<select className={`mt-1.5 ${select}`} value={to} onChange={(e) => setTo(e.target.value)}><option value="1">$1</option><option value="5">$5</option></select></label>
        <Field label="Only purchases of at least" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} hint="Enter 0 for every purchase" />
        <label className="block text-[15px] font-medium">What to do with change<select className={`mt-1.5 ${select}`} value={mode} onChange={(e) => setMode(e.target.value as "invest" | "save")}><option value="invest">Save towards investing</option><option value="save">Just save it</option></select></label>
        {mode === "invest" && <Field label="Tell me when I reach" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} hint="You approve every investment yourself" />}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Button type="submit" busy={busy}>Save settings</Button>
    </form>
  );
}
