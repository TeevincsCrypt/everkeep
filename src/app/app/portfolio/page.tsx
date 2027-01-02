"use client";
import { useEffect, useRef, useState } from "react";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Button, ButtonLink, Dialog, Empty, Field, Notice, Page, Row, Section } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";
import { suggestAsset } from "@/lib/merchants";
import { signTransaction } from "@/lib/sign";
import { summarize } from "@/lib/types";

type Asset = { ticker: string; symbol: string; name: string; mint: string; price: number | null; change24h: number | null; logo: string | null };
type Source = "change" | "investment";
const MIN = 1_000_000n; // $1, also enforced by the server
const sources: Record<Source, string> = { investment: "Set aside for investing", change: "Change Vault" };
const cents = (v: bigint) => toDecimal(v - (v % 10_000n));
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export default function Portfolio() {
  const { data, refresh } = useOverview();
  const on = data.capabilities.investing;
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [buying, setBuying] = useState<Asset | null>(null);
  useEffect(() => { if (on) api<{ assets: Asset[] }>("/assets").then((r) => setAssets(r.assets), (e) => setError(explain(e))); }, [on]);

  const preferred = data.preferences?.selected_assets ?? [];
  const change = BigInt(data.ledger.change), reserve = BigInt(data.ledger.investment);
  const canInvest = change >= MIN || reserve >= MIN;
  const lastShop = data.roundups.find((r) => r.status === "saved" && r.suggested_company)?.merchant ?? null;
  const suggestion = assets && suggestAsset(lastShop, assets.map((a) => a.ticker), preferred);
  const suggested = suggestion && assets?.find((a) => a.ticker === suggestion.ticker);
  const items = activityItems({ ...data, sends: [], transfers: [], sponsorships: [], cardTransactions: [], cardPayments: [], roundups: [], allocations: [] });

  const held = new Map<string, { asset: string; cost: bigint; qty: number; mint: string }>();
  for (const i of data.investments.filter((x) => x.status === "completed")) {
    const h = held.get(i.asset_mint) ?? { asset: i.asset, cost: 0n, qty: 0, mint: i.asset_mint };
    h.cost += BigInt(i.amount);
    h.qty += Number(i.token_quantity ?? 0) / 10 ** (i.token_decimals ?? 0);
    held.set(i.asset_mint, h);
  }

  async function toggle(ticker: string) {
    const p = data.preferences;
    const next = preferred.includes(ticker) ? preferred.filter((t) => t !== ticker) : [ticker, ...preferred].slice(0, 12);
    try {
      await api("/preferences", { method: "PUT", body: { roundupsEnabled: p?.roundups_enabled ?? true, roundTo: p?.round_to === "5000000" ? "5" : "1", minPurchase: toDecimal(BigInt(p?.min_purchase ?? 0)), mode: p?.mode ?? "invest", threshold: toDecimal(BigInt(p?.investment_threshold ?? 25_000_000)), assets: next } });
      await refresh();
    } catch (e) { setError(explain(e)); }
  }
  const shown = (assets ?? []).filter((a) => `${a.ticker} ${a.name}`.toLowerCase().includes(query.toLowerCase())).slice(0, 40);
  return (
    <Page title={<>Your <i className="it">investments</i></>} intro="Tokenized stocks bought with your spare change or money you set aside, held in your own Solana wallet.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><div className="rounded-card bg-white p-6 sm:p-7"><p className="text-muted">Invested, at cost</p><p className="tnum mt-1 text-[48px] leading-none font-medium">{formatUsd(summarize(data).invested)}</p></div><div className="rounded-card bg-[linear-gradient(160deg,#dff5e8,#a5dfc0)] p-6 sm:p-7"><p className="text-pine">Change ready to invest</p><p className="tnum mt-1 text-[48px] leading-none font-medium text-leaf-dark">{formatUsd(change)}</p></div><div className="rounded-card bg-mint p-6 sm:col-span-2 sm:p-7 lg:col-span-1"><p className="text-pine">Set aside for investing</p><p className="tnum mt-1 text-[48px] leading-none font-medium text-leaf-dark">{formatUsd(reserve)}</p></div></div>
      {error && <div className="mt-6"><Notice tone="bad">{error}</Notice></div>}
      {suggested && change >= MIN && <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-card bg-mint p-6"><div><p className="text-lg font-semibold">Invest your change in {suggested.name}?</p><p className="mt-1 text-leaf-dark">{suggestion.reason === "merchant" ? `Suggested because you shopped at ${lastShop}.` : "Your preferred company."} Nothing is bought until you approve.</p></div><Button onClick={() => setBuying(suggested)}>Review</Button></section>}
      {held.size > 0 && <Section title="What you hold"><ul className="divide-y divide-line rounded-card bg-white px-5 py-2 sm:px-7">{[...held.values()].map((h) => { const price = assets?.find((a) => a.mint === h.mint)?.price; return <li key={h.mint} className="flex items-center justify-between py-3.5"><div><p className="font-medium">{h.asset}</p><p className="tnum text-sm text-muted">{h.qty.toLocaleString("en-US", { maximumFractionDigits: 6 })} tokens</p></div><div className="text-right"><p className="tnum font-medium">{price ? usd(price * h.qty) : "Price unavailable"}</p><p className="tnum text-sm text-muted">Cost {formatUsd(h.cost)}</p></div></li>; })}</ul></Section>}
      <Section title="Companies">
        {!on ? <Empty title="Buying isn't available here yet" action={<ButtonLink look="quiet" href="/app/vault">Go to your Change Vault</ButtonLink>}>Tokenized stocks trade only on Solana&apos;s main network, so there is nothing real to buy on this version. Your change keeps adding up, and we won&apos;t show you a pretend purchase.</Empty>
          : !assets ? !error && <div className="h-40 animate-pulse rounded-card bg-surface" /> : <>
            {!canInvest && <div className="mb-5"><Notice tone="wait">To buy a stock, set aside at least {formatUsd(MIN)} for investing, or let round-ups fill your Change Vault.</Notice></div>}
            <Field label="Find a company" value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="mt-4 divide-y divide-line rounded-card bg-white px-5 py-2 sm:px-7">
              {shown.map((a) => (
                <li key={a.mint} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="truncate font-medium">{a.name}</p><p className="tnum text-sm text-muted">{a.symbol}{a.price ? `, ${usd(a.price)}` : ""}{a.change24h != null ? ` (${a.change24h > 0 ? "+" : ""}${a.change24h.toFixed(1)}% today)` : ""}</p></div>
                  <div className="flex gap-2"><Button look="quiet" aria-pressed={preferred.includes(a.ticker)} className="aria-pressed:bg-mint" onClick={() => toggle(a.ticker)}>{preferred.includes(a.ticker) ? "Preferred" : "Prefer"}</Button><Button look="soft" onClick={() => setBuying(a)}>Invest</Button></div>
                </li>
              ))}
            </ul>
            {!shown.length && <p className="py-6 text-muted">No supported company matches that.</p>}
          </>}
      </Section>
      <Section title="History">{items.length ? <ActivityList items={items} /> : <Empty title="No investments yet">Purchases you approve will be listed here with their Solana receipt.</Empty>}</Section>
      <Dialog open={!!buying} onClose={() => setBuying(null)} title={`Invest in ${buying?.name ?? ""}`}>{buying && (!canInvest ? <NotYet change={change} reserve={reserve} /> : <Buy asset={buying} onDone={() => setBuying(null)} />)}</Dialog>
    </Page>
  );
}

/** Shown instead of the order form until there is enough to invest, so the button always explains itself. */
function NotYet({ change, reserve }: { change: bigint; reserve: bigint }) {
  const free = summarize(useOverview().data).unallocated ?? 0n;
  const [step, label, href] = free >= MIN ? [`You have ${formatUsd(free)} in your wallet that isn't set aside for anything. Set some aside for investing and you can buy straight away.`, "Set money aside", "/app/allocate?for=investing"]
    : ["Bring some USDC into your wallet, then set part of it aside for investing.", "Add money", "/app/add"];
  return (
    <div className="space-y-4">
      <dl><Row label="Set aside for investing">{formatUsd(reserve)}</Row><Row label="In your Change Vault">{formatUsd(change)}</Row><Row label="Smallest investment">{formatUsd(MIN)}</Row></dl>
      <p className="leading-relaxed text-muted">{step} Round-ups from your virtual card add to your Change Vault too.</p>
      <ButtonLink href={href} className="w-full">{label}</ButtonLink>
    </div>
  );
}

function Buy({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const { data, refresh } = useOverview();
  const funds: Record<Source, bigint> = { change: BigInt(data.ledger.change), investment: BigInt(data.ledger.investment) };
  const [source, setSource] = useState<Source>(funds.change >= MIN ? "change" : "investment");
  const max = funds[source];
  // Spare change is offered in full. Money set aside starts empty, so nobody invests all of it by accident.
  const [text, setText] = useState(source === "change" ? cents(max) : "");
  const [order, setOrder] = useState<{ id: string; fee: string | null } | null>(null);
  const [eligible, setEligible] = useState(false);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const amount = parseUsd(text);
  const prepare = () => { key.current ??= crypto.randomUUID(); return api<{ id: string; fee: string | null; transaction: string }>("/investments", { body: { ticker: asset.ticker, amount: text, source, key: key.current } }); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(explain(e)); } setBusy(false); };
  if (!order) return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => setOrder(await prepare())); }}>
      <fieldset>
        <legend className="mb-2 text-[15px] font-medium">Pay from</legend>
        <div className="grid gap-2">
          {(Object.keys(sources) as Source[]).map((s) => (
            <label key={s} className="flex cursor-pointer items-center gap-3 rounded-field bg-surface p-4 has-checked:bg-mint has-disabled:cursor-default has-disabled:opacity-60">
              <input type="radio" name="source" className="size-4 accent-leaf" checked={source === s} disabled={funds[s] < MIN} onChange={() => { setSource(s); setText(s === "change" ? cents(funds[s]) : ""); key.current = null; }} />
              <span className="flex-1 font-semibold">{sources[s]}</span><span className="tnum">{formatUsd(funds[s])}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} onChange={(e) => { setText(e.target.value); key.current = null; }} hint={`${formatUsd(max)} available, from $1`} />
      {source === "investment" && data.preferences?.roundups_enabled !== false && data.cards.length > 0 && <p className="text-sm text-muted">Round-ups are paid from this money too, so leave a little for them.</p>}
      {amount !== null && amount > max && <Notice tone="bad">That&apos;s more than the {formatUsd(max)} available.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" className="w-full" busy={busy} disabled={!amount || amount < MIN || amount > max}>Review</Button>
    </form>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      // Prices move, so the trade is rebuilt fresh at the moment of approval.
      const fresh = await prepare();
      const transaction = await signTransaction(fresh.transaction, data.solanaAddress!, data.solanaWalletType!, pw);
      await api(`/investments/${fresh.id}`, { body: { transaction, eligible: true } });
      await refresh();
      onDone();
    }); }}>
      <dl><Row label="You pay">{formatUsd(amount!)}</Row><Row label="From">{sources[source]}</Row><Row label="You get about">{asset.price ? `${(Number(amount) / 1e6 / asset.price).toFixed(6)} ${asset.symbol}` : asset.symbol}</Row><Row label="Trading fee, included">{order.fee ? `about ${toDecimal(BigInt(order.fee))} USDC` : "Shown in your wallet"}</Row><Row label="Solana network fee">Paid from your SOL</Row></dl>
      <p className="text-[15px] leading-relaxed text-muted">This is a token from a third-party issuer that tracks the stock&apos;s price. It may not give you voting rights or dividends, and it can lose value.</p>
      <label className="flex cursor-pointer gap-3 rounded-field bg-surface p-4 text-[15px]"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-leaf" checked={eligible} onChange={(e) => setEligible(e.target.checked)} />I&apos;m not a US person, and tokenized stocks are allowed where I live.</label>
      {data.solanaWalletType === "everkeep" && <Field label="Wallet password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" className="w-full" busy={busy} disabled={!eligible}>Approve investment</Button>
    </form>
  );
}
