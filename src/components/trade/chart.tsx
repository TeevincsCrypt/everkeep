"use client";
import { CandlestickSeries, createChart, HistogramSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { type Candle, compact, percent, price, type Timeframe, timeframes } from "@/lib/terminal";
import type { Source } from "@/lib/market-backup";
import { Credit, Problem, useLive } from "./data";

const UP = "#2bb283", DOWN = "#dc3f4c";
type Parts = { chart: IChartApi; candles: ISeriesApi<"Candlestick">; volume: ISeriesApi<"Histogram"> };

export function PriceChart({ mint, symbol }: { mint: string; symbol: string }) {
  const [tf, setTf] = useState<Timeframe>("5m");
  const { data, error, retry } = useLive<{ candles: Candle[]; source?: Source }>(`/tokens/${mint}/candles?tf=${tf}`, 20_000);
  const box = useRef<HTMLDivElement>(null), parts = useRef<Parts | null>(null), shown = useRef(""), byTime = useRef(new Map<number, Candle>());
  const [hover, setHover] = useState<Candle | null>(null);

  useEffect(() => {
    const chart = createChart(box.current!, {
      autoSize: true, layout: { background: { color: "transparent" }, textColor: "#93a69c", fontFamily: "Instrument Sans Variable, sans-serif", panes: { separatorColor: "#1c3027", enableResize: false } },
      grid: { vertLines: { visible: false }, horzLines: { color: "#16271f" } },
      rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false });
    // Volume sits in its own strip below, so it never shares a scale with the price.
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "custom", formatter: (v: number) => compact(v, "$"), minMove: 0.01 }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes()[0].setStretchFactor(4); chart.panes()[1].setStretchFactor(1);
    chart.subscribeCrosshairMove((e) => setHover(e.time === undefined ? null : byTime.current.get(e.time as number) ?? null));
    parts.current = { chart, candles, volume };
    return () => { chart.remove(); parts.current = null; };
  }, []);

  // The chart library only knows UTC, so times are shifted to read as the viewer's own clock. Daily candles keep their date.
  useEffect(() => {
    const p = parts.current;
    if (!p || !data) return;
    byTime.current = new Map([...data.candles].filter((c) => [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite)).sort((a, b) => a.t - b.t)
      .map((c) => [tf === "1D" ? c.t : c.t - new Date(c.t * 1000).getTimezoneOffset() * 60, c]));
    const all = [...byTime.current], last = all.at(-1)?.[1].c ?? 1;
    p.candles.applyOptions({ priceFormat: { type: "custom", formatter: (v: number) => price(v, ""), minMove: 10 ** (Math.floor(Math.log10(Math.abs(last) || 1)) - 4) } });
    p.candles.setData(all.map(([t, c]) => ({ time: t as UTCTimestamp, open: c.o, high: c.h, low: c.l, close: c.c })));
    p.volume.setData(all.map(([t, c]) => ({ time: t as UTCTimestamp, value: c.v ?? 0, color: (c.c >= c.o ? UP : DOWN) + "80" })));
    const view = `${mint}:${tf}`;
    if (shown.current !== view && all.length) { shown.current = view; p.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-2, all.length - 110), to: all.length + 3 }); }
  }, [data, tf, mint]);

  const c = hover ?? data?.candles.at(-1), empty = data && !data.candles.length;
  return (
    <section aria-label={`${symbol} price chart`} className="rounded-card bg-panel p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div role="group" aria-label="Timeframe" className="flex">
          {timeframes.map((t) => <button key={t} type="button" aria-pressed={t === tf} onClick={() => { setTf(t); setHover(null); }} className={`min-h-11 rounded-full px-3 text-[15px] font-semibold sm:px-4 ${t === tf ? "bg-(--accent) text-(--on-accent)" : "text-fog hover:text-white"}`}>{t}</button>)}
        </div>
        {c && <dl className="tnum flex flex-wrap gap-x-3 px-2 text-sm">{([["Open", price(c.o)], ["High", price(c.h)], ["Low", price(c.l)], ["Close", price(c.c)], ["Change", percent(c.o ? (c.c / c.o - 1) * 100 : null)], ["Vol", compact(c.v, "$")]] as const).map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-fog">{k}</dt><dd>{v}</dd></div>)}</dl>}
      </div>
      <div className="relative mt-3 h-[340px] sm:h-[460px]">
        <div ref={box} className={`size-full ${data && !empty ? "" : "invisible"}`} />
        {!data && !error && <div role="status" aria-label="Loading chart" className="absolute inset-0 animate-pulse rounded-field bg-white/[.03]" />}
        {!data && error && <div className="absolute inset-0 grid place-items-center"><Problem retry={retry}>{error}</Problem></div>}
        {empty && <div className="absolute inset-0 grid place-items-center"><Problem>No trades in this timeframe yet. Try a longer one.</Problem></div>}
      </div>
      <Credit source={data?.source} />
    </section>
  );
}
