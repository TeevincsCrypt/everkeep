"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink } from "lucide-react";
import { PriceChart } from "@/components/trade/chart";
import type { Source } from "@/lib/market-backup";
import { Credit, Problem, TokenLogo, useLive } from "@/components/trade/data";
import { TradePanel } from "@/components/trade/panel";
import { shortAddress } from "@/components/ui";
import { ago, changeColor, compact, type Holder, percent, price, type Token, type Trade } from "@/lib/terminal";

const yesNo = (v: boolean | null | undefined, yes: string, no: string) => (v == null ? "Unknown" : v ? yes : no);
const out = "underline decoration-white/25 underline-offset-4 hover:decoration-white";

const priced = (t: Token) => t.price != null;

export default function TokenPage() {
  const { mint } = useParams<{ mint: string }>();
  const { data: t, error, retry } = useLive<Token>(`/tokens/${mint}`, 15_000, priced);
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (t) document.title = `${t.symbol} ${price(t.price)}`; }, [t]);
  const back = <Link href="/trade" className="mb-3 inline-flex min-h-11 items-center gap-2 text-[15px] text-fog hover:text-white"><ArrowLeft className="size-4" aria-hidden />Markets</Link>;
  if (!t) return <>{back}{error ? <div className="rounded-card bg-panel"><Problem retry={retry}>{error}</Problem></div> : <div role="status" aria-label="Loading token" className="h-[60vh] animate-pulse rounded-card bg-panel" />}</>;
  const stats = [
    ["Market cap", compact(t.mcap, "$")], ["Volume, 24h", compact(t.volume24h, "$")], ["Liquidity", compact(t.liquidity, "$")], ["Holders", compact(t.holders)],
    ["Supply", compact(t.supply)], ["Fully diluted value", compact(t.fdv, "$")], ["Age", t.createdAt ? ago(t.createdAt) : "–"],
    ["Verified by Jupiter", yesNo(t.verifiedByJupiter, "Yes", "No")], ["New supply can be created", yesNo(t.mintRevoked, "No", "Yes")], ["Accounts can be frozen", yesNo(t.freezeRevoked, "No", "Yes")],
  ];
  return (
    <>
      {back}
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <TokenLogo src={t.logo} symbol={t.symbol} size="size-12" />
          <div className="min-w-0"><h1 className="truncate text-2xl font-medium">{t.symbol} <span className="text-base tracking-normal text-fog">{t.name}</span></h1>
            <button type="button" onClick={() => navigator.clipboard.writeText(t.mint).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})} className="inline-flex min-h-8 items-center gap-1.5 text-sm text-fog hover:text-white">{copied ? <>Copied<Check className="size-3.5" aria-hidden /></> : <><span className="sr-only">Copy address </span>{shortAddress(t.mint)}<Copy className="size-3.5" aria-hidden /></>}</button></div>
        </div>
        <p className="tnum text-[28px] font-medium tracking-tight">{price(t.price)} <span className={`text-base ${changeColor(t.change24h)}`}>{percent(t.change24h)} <span className="ml-1 text-fog">24h</span></span></p>
      </div>
      {error && <p role="status" className="mb-4 text-[15px] text-gold">Prices may be out of date. {error}</p>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="lg:col-start-1"><PriceChart mint={mint} symbol={t.symbol} /></div>
        <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <TradePanel key={mint} token={t} />
          <section aria-labelledby="stats" className="rounded-card bg-panel p-5"><h2 id="stats" className="mb-3 text-lg font-medium">Stats</h2>
            <dl className="tnum space-y-2.5 text-[15px]">{stats.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-fog">{k}</dt><dd>{v}</dd></div>)}</dl></section>
        </div>
        <Lists mint={mint} symbol={t.symbol} />
      </div>
    </>
  );
}

function Lists({ mint, symbol }: { mint: string; symbol: string }) {
  const [tab, setTab] = useState<"trades" | "holders">("trades");
  return (
    <section aria-label={`${symbol} trades and holders`} className="overflow-hidden rounded-card bg-panel lg:col-start-1">
      <div role="group" aria-label="Show" className="flex gap-6 border-b border-edge px-5">
        {([["trades", "Latest trades"], ["holders", "Top holders"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`min-h-13 border-b-2 text-[15px] font-semibold ${tab === k ? "border-(--accent)" : "border-transparent text-fog hover:text-white"}`}>{l}</button>)}
      </div>
      <div className="max-h-[520px] overflow-y-auto">{tab === "trades" ? <Trades mint={mint} symbol={symbol} /> : <Holders mint={mint} />}</div>
    </section>
  );
}
const table = "tnum w-full text-right text-[15px] [&_td]:py-2.5 [&_td]:pr-5 [&_th]:py-2.5 [&_th]:pr-5 [&_th]:font-medium [&_th:first-child]:pl-5 [&_td:first-child]:pl-5 [&_tbody_tr]:border-t [&_tbody_tr]:border-edge/60";
const Loading = () => <div role="status" aria-label="Loading" className="h-48 animate-pulse bg-white/[.03]" />;

function Trades({ mint, symbol }: { mint: string; symbol: string }) {
  const { data, error, retry } = useLive<{ trades: Trade[]; source?: Source }>(`/tokens/${mint}/trades`, 10_000);
  if (!data) return error ? <Problem retry={retry}>{error}</Problem> : <Loading />;
  if (!data.trades.length) return <Problem>No trades yet.</Problem>;
  return (
    <><table className={table}>
      <thead className="text-sm text-fog"><tr><th scope="col" className="text-left">Side</th><th scope="col">Value</th><th scope="col" className="max-sm:hidden">{symbol}</th><th scope="col">Price</th><th scope="col">Time</th><th scope="col" className="max-sm:hidden">Receipt</th></tr></thead>
      <tbody>{data.trades.map((x) => (
        <tr key={x.id}><td className={`text-left font-semibold ${x.side === "buy" ? "text-up" : "text-down"}`}>{x.side === "buy" ? "Buy" : "Sell"}</td><td>{price(x.usd)}</td><td className="max-sm:hidden">{compact(x.amount)}</td><td>{price(x.price)}</td><td className="text-fog">{ago(x.at)}</td>
          <td className="max-sm:hidden">{x.tx && <a href={`https://solscan.io/tx/${x.tx}`} target="_blank" rel="noreferrer" aria-label="View trade on Solscan" className="inline-block p-1 text-fog hover:text-white"><ExternalLink className="size-4" aria-hidden /></a>}</td></tr>
      ))}</tbody>
    </table><Credit source={data.source} /></>
  );
}
function Holders({ mint }: { mint: string }) {
  const { data, error, retry } = useLive<{ holders: Holder[]; source?: Source }>(`/tokens/${mint}/holders`, 60_000);
  if (!data) return error ? <Problem retry={retry}>{error}</Problem> : <Loading />;
  if (!data.holders.length) return <Problem>No holders to show yet.</Problem>;
  return (
    <><table className={table}>
      <thead className="text-sm text-fog"><tr><th scope="col" className="text-left">Wallet</th><th scope="col">Amount</th><th scope="col">Share</th></tr></thead>
      <tbody>{data.holders.map((h, i) => <tr key={h.wallet}><td className="text-left"><span className="mr-3 inline-block w-6 text-fog">{i + 1}</span><a href={`https://solscan.io/account/${h.wallet}`} target="_blank" rel="noreferrer" className={out}>{shortAddress(h.wallet)}</a></td><td>{compact(h.amount)}</td><td>{h.pct == null ? "–" : `${h.pct.toFixed(2)}%`}</td></tr>)}</tbody>
    </table><Credit source={data.source} /></>
  );
}
