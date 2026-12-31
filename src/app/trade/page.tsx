"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Problem, TokenLogo, useLive } from "@/components/trade/data";
import { ago, changeColor, compact, percent, price, type Token } from "@/lib/terminal";

const tabs = ["Trending", "New", "Stocks"] as const;
type Tab = (typeof tabs)[number];
const columns = [["price", "Price", ""], ["change24h", "24h change", ""], ["mcap", "Market cap", "max-md:hidden"], ["volume24h", "Volume", "max-md:hidden"]] as const;
type Column = (typeof columns)[number][0];
const inTab: Record<Tab, (all: Token[]) => Token[]> = {
  // When the market drops its rankings along with its prices, the rest of the list follows in the order it was sent.
  Trending: (a) => {
    const ranked = a.filter((t) => t.trendingRank != null).sort((x, y) => x.trendingRank! - y.trendingRank!);
    return ranked.length >= 5 ? ranked : [...ranked, ...a.filter((t) => t.trendingRank == null)];
  },
  New: (a) => a.filter((t) => t.listedAt && !t.stock).sort((x, y) => Date.parse(y.listedAt!) - Date.parse(x.listedAt!)),
  Stocks: (a) => a.filter((t) => t.stock).sort((x, y) => (y.volume24h ?? 0) - (x.volume24h ?? 0)),
};

const priced = (d: { tokens: Token[] }) => d.tokens.some((t) => t.price != null);

export default function Tokens() {
  const { data, error, retry } = useLive<{ tokens: Token[] }>("/tokens", 30_000, priced);
  const [tab, setTab] = useState<Tab>("Trending");
  const [sort, setSort] = useState<{ by: Column; up: boolean } | null>(null);
  const rows = useMemo(() => {
    const list = inTab[tab](data?.tokens ?? []);
    return sort ? [...list].sort((a, b) => (sort.up ? 1 : -1) * ((a[sort.by] ?? -Infinity) - (b[sort.by] ?? -Infinity)) || 0) : list;
  }, [data, tab, sort]);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-medium">Markets</h1>
        <div role="group" aria-label="Token list" className="flex gap-1 rounded-full bg-white/5 p-1">
          {tabs.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setSort(null); }} className={`min-h-10 rounded-full px-4 text-[15px] font-semibold sm:px-5 ${tab === t ? "bg-(--accent) text-(--on-accent)" : "text-fog hover:text-white"}`}>{t}</button>)}
        </div>
      </div>
      {tab === "Stocks" && <p className="mb-4 max-w-3xl text-[15px] text-fog">Tokenized stocks follow a share&apos;s price but don&apos;t give you the rights of owning the share. They aren&apos;t offered to US persons and may be restricted where you live.</p>}
      {error && data && <p role="status" className="mb-4 text-[15px] text-gold">Prices may be out of date. {error}</p>}
      <div className="overflow-hidden rounded-card bg-panel">
        {!data ? (error ? <Problem retry={retry}>{error}</Problem> : <div role="status" aria-label="Loading tokens" className="space-y-px">{Array.from({ length: 10 }, (_, i) => <div key={i} className="h-16 animate-pulse bg-white/[.03]" />)}</div>)
          : !rows.length ? <Problem>Nothing here right now.</Problem>
          : (
            <table className="tnum w-full table-fixed text-right text-[15px]">
              <thead className="text-sm text-fog"><tr className="border-b border-edge">
                <th scope="col" className="w-[44%] py-3 pl-4 text-left font-medium sm:pl-6 md:w-[36%]">Token</th>
                {columns.map(([key, label, cls]) => (
                  <th key={key} scope="col" aria-sort={sort?.by === key ? (sort.up ? "ascending" : "descending") : undefined} className={`font-medium last:pr-6 max-md:last:pr-4 ${key === "change24h" ? "max-md:pr-4" : ""} ${cls}`}>
                    <button type="button" onClick={() => setSort((s) => (s?.by === key ? { by: key, up: !s.up } : { by: key, up: false }))} className="inline-flex min-h-11 items-center gap-1 hover:text-white">
                      {key === "change24h" ? <><span className="sm:hidden">24h</span><span className="max-sm:hidden">{label}</span></> : label}{sort?.by === key && (sort.up ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />)}
                    </button>
                  </th>
                ))}
              </tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.mint} className="relative border-b border-edge/60 last:border-0 hover:bg-white/[.03]">
                  <th scope="row" className="py-3 pl-4 text-left font-normal sm:pl-6">
                    <Link href={`/trade/${t.mint}`} className="flex items-center gap-3 after:absolute after:inset-0">
                      <TokenLogo src={t.logo} symbol={t.symbol} />
                      <span className="min-w-0"><b className="block truncate font-semibold">{t.symbol}</b>
                        <span className="block truncate text-sm text-fog"><span className="md:hidden"><span className="block">Cap {compact(t.mcap, "$")}</span><span className="block">Vol {compact(t.volume24h, "$")}</span></span><span className="max-md:hidden">{t.name}{tab === "New" && ` · added ${ago(t.listedAt!)} ago`}</span></span>
                      </span>
                    </Link>
                  </th>
                  <td>{price(t.price)}</td>
                  <td className={`max-md:pr-4 ${changeColor(t.change24h)}`}>{percent(t.change24h)}</td>
                  <td className="max-md:hidden">{compact(t.mcap, "$")}</td>
                  <td className="pr-6 max-md:hidden">{compact(t.volume24h, "$")}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
      </div>
    </>
  );
}
