"use client";
import { useState } from "react";
import { formatUsd } from "@/lib/money";
import { computeRoundup } from "@/lib/roundup";
import { SplitBar } from "./split-bar";

const purchases = [["Corner cafe", 8_400_000n], ["Groceries", 31_250_000n], ["Train ticket", 14_700_000n]] as const;

/** Uses the product's own round-up maths, with example purchases. */
export function MoneyDemo() {
  const [amount, setAmount] = useState(200);
  const [share, setShare] = useState(75);
  const [bought, setBought] = useState(1);
  const total = BigInt(amount) * 1_000_000n;
  const spendTotal = (total * BigInt(share)) / 100n;
  const done = purchases.slice(0, bought);
  const settings = { enabled: true, roundTo: 1_000_000n, minPurchase: 0n };
  const spent = done.reduce((a, [, v]) => a + v, 0n);
  const wanted = done.reduce((a, [, v]) => a + (computeRoundup(v, settings)?.change ?? 0n), 0n);
  const reserve = total - spendTotal;
  const change = wanted < reserve ? wanted : reserve;
  const left = spendTotal > spent ? spendTotal - spent : 0n;
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="space-y-8">
        <label className="block"><span className="flex justify-between font-medium">Bring from Base <b className="tnum font-semibold">{formatUsd(total)}</b></span><input type="range" min={100} max={1000} step={50} value={amount} onChange={(e) => setAmount(+e.target.value)} className="mt-3 h-8 w-full accent-leaf" /></label>
        <label className="block"><span className="flex justify-between font-medium">Keep for spending <b className="tnum font-semibold">{share}%</b></span><input type="range" min={60} max={95} step={5} value={share} onChange={(e) => setShare(+e.target.value)} className="mt-3 h-8 w-full accent-leaf" /></label>
        <fieldset>
          <legend className="font-medium">Then use your card</legend>
          <ul className="mt-2">
            {purchases.map(([name, v], i) => (
              <li key={name} className="border-b border-line last:border-0">
                <label className="flex min-h-13 cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-leaf" checked={i < bought} onChange={(e) => setBought(e.target.checked ? i + 1 : i)} />
                  <span className="flex-1">{name}</span><span className="tnum font-medium">{formatUsd(v)}</span><span className="tnum w-14 text-right font-semibold text-leaf-dark">+{formatUsd(computeRoundup(v, settings)?.change ?? 0n)}</span></label>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
      <div className="self-center rounded-card bg-pine p-6 text-paper sm:p-9">
        <p className="text-mint/80">Your spare change so far</p>
        <p className="tnum mt-1 mb-9 text-[56px] leading-none font-semibold tracking-tight sm:text-[72px]" aria-live="polite">{formatUsd(change)}</p>
        <SplitBar onDark parts={[{ label: "Left to spend", amount: left, color: "#d9efdf" }, { label: "Spent", amount: spent, color: "#4d6c61" }, { label: "Investing", amount: reserve - change, color: "#5fc48d" }, { label: "Change Vault", amount: change, color: "#e9c46a" }]} />
        <p className="mt-7 text-sm text-mint/70">Example only. Leaves out transfer and card fees, which you always see before you confirm.</p>
      </div>
    </div>
  );
}
