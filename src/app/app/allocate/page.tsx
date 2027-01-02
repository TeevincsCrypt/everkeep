"use client";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useOverview } from "@/components/overview";
import { SplitBar } from "@/components/split-bar";
import { Button, ButtonLink, Field, Notice, Page } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";
import { summarize } from "@/lib/types";

const buckets = { spending: ["Spending", "For topping up your virtual card."], investment: ["Investing", "Buys the stocks you choose and pays for round-ups. It can't fund your card."] } as const;

export default function Allocate() {
  const { data, refresh } = useOverview();
  const s = summarize(data);
  const [bucket, setBucket] = useState<keyof typeof buckets>(useSearchParams().get("for") === "investing" ? "investment" : "spending");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const key = useRef<string | null>(null);
  const amount = parseUsd(text);
  const max = direction === "in" ? (s.unallocated ?? 0n) : BigInt(data.ledger[bucket]);
  const ok = amount !== null && amount > 0n && amount <= max;
  const edit = (fn: () => void) => { fn(); key.current = null; setMsg(null); };

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      // Same key on retry, so a dropped response can't allocate twice.
      key.current ??= crypto.randomUUID();
      await api("/allocate", { body: { bucket, direction, amount: text, key: key.current } });
      key.current = null;
      await refresh();
      setText("");
      setMsg({ tone: "good", text: direction === "in" ? `${formatUsd(amount!)} set aside for ${buckets[bucket][0].toLowerCase()}.` : `${formatUsd(amount!)} released.` });
    } catch (e) {
      setMsg({ tone: "bad", text: explain(e) });
    }
    setBusy(false);
  }

  return (
    <Page title={<>Allocate <i className="it">your USDC</i></>} intro="Decide what each dollar is for. The USDC stays in your own wallet; this only sets how Everkeep may use it.">
      <div className="rounded-card bg-white p-6 sm:p-7"><SplitBar parts={[
        { label: "Spending", amount: BigInt(data.ledger.spending), color: "#1b7a4b" }, { label: "Investing", amount: BigInt(data.ledger.investment), color: "#5fc48d" },
        { label: "Change Vault", amount: BigInt(data.ledger.change), color: "#d9a92f" }, { label: "Not allocated", amount: s.unallocated, color: "#b9c2ba" },
      ]} /></div>
      <form onSubmit={(e) => { e.preventDefault(); if (ok && !busy) void submit(); }} className="mt-3 space-y-6 rounded-card bg-white p-6 sm:p-7 [&>*]:max-w-lg">
        <fieldset>
          <legend className="mb-2 text-[15px] font-medium">What is it for?</legend>
          <div className="grid gap-2">
            {(Object.keys(buckets) as (keyof typeof buckets)[]).map((b) => (
              <label key={b} className="flex cursor-pointer items-start gap-3 rounded-field bg-surface p-4 has-checked:bg-mint">
                <input type="radio" name="bucket" className="mt-1 size-4 accent-leaf" checked={bucket === b} onChange={() => edit(() => setBucket(b))} />
                <span><span className="font-semibold">{buckets[b][0]}</span><span className="block text-[15px] text-muted">{buckets[b][1]}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-1 rounded-full bg-surface p-1">
          {(["in", "out"] as const).map((d) => <button key={d} type="button" aria-pressed={direction === d} onClick={() => edit(() => setDirection(d))} className="min-h-11 rounded-full text-[15px] font-semibold text-muted aria-pressed:bg-white aria-pressed:text-ink">{d === "in" ? "Set aside" : "Release"}</button>)}
        </div>
        <div>
          <Field label="Amount in USDC" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} onChange={(e) => edit(() => setText(e.target.value))} hint={`${formatUsd(max)} available`} />
          <button type="button" className="mt-1 min-h-11 text-[15px] font-semibold text-leaf-dark" onClick={() => edit(() => setText(toDecimal(max)))}>Use the full amount</button>
        </div>
        {amount !== null && amount > max && <Notice tone="bad">That&apos;s more than the {formatUsd(max)} available.</Notice>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {msg?.tone === "good" && bucket === "investment" && direction === "in" && data.capabilities.investing && <ButtonLink look="soft" href="/app/portfolio" className="w-full">Choose a stock</ButtonLink>}
        <Button type="submit" className="w-full" disabled={!ok} busy={busy}>{direction === "in" ? "Set aside" : "Release"} {ok ? formatUsd(amount) : ""}</Button>
      </form>
    </Page>
  );
}
