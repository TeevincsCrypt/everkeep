"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityList, activityItems } from "@/components/activity";
import { NotOpen } from "@/components/demo";
import { useOverview } from "@/components/overview";
import { Button, Field, Notice, Page, Row, Section, shortAddress } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { MIN_TRANSFER, NETWORKS, type NetworkKey, SOLANA } from "@/lib/chains";
import { balancesOn, type BurnArgs, discoverWallets, ensureAllowance, type EvmWallet, requestAccount, sendBurn, switchTo } from "@/lib/evm";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";

type Balance = { usdc: bigint; gas: bigint } | "unavailable";
type Quote = { fast: boolean; fee: string; maxFee: string; minReceived: string; destination: string; sponsoredLamports: string };

export default function AddMoney() {
  const { data, refresh } = useOverview();
  const router = useRouter();
  const address = data.evmAddress as `0x${string}`;
  const [balances, setBalances] = useState<Partial<Record<NetworkKey, Balance>>>({});
  const [chosen, setChosen] = useState<NetworkKey | null>(null);
  const [wallets, setWallets] = useState<EvmWallet[] | null>(null);
  const [text, setText] = useState("");
  const [quote, setQuote] = useState<{ for: string; q: Quote } | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const amount = parseUsd(text);
  const wallet = wallets?.find((w) => w.rdns === localStorage.getItem("everkeep.evm")) ?? wallets?.[0];

  const load = useCallback(() => Promise.all(NETWORKS.map((n) => balancesOn(n, address).then((b): Balance => b, (): Balance => "unavailable").then((b) => setBalances((all) => ({ ...all, [n.key]: b }))))), [address]);
  // Until someone picks, follow the money: the network holding the most USDC.
  const held = (k: NetworkKey) => { const b = balances[k]; return b && b !== "unavailable" ? b.usdc : 0n; };
  const from = NETWORKS.find((n) => n.key === chosen) ?? NETWORKS.reduce((a, n) => (held(n.key) > held(a.key) ? n : a));
  const now = balances[from.key];
  const bal = now === "unavailable" ? null : now ?? null;
  useEffect(() => { void load(); }, [load]);
  useEffect(() => discoverWallets(setWallets), []);

  const tooMuch = amount !== null && bal !== null && amount > bal.usdc;
  const valid = amount !== null && amount >= MIN_TRANSFER && !tooMuch && data.capabilities.money;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    const t = setTimeout(() => api<Quote>(`/transfers/quote?from=${from.key}&amount=${encodeURIComponent(text.trim())}`).then(
      (q) => { if (live) { setQuote({ for: `${from.key}:${text}`, q }); setError(null); } }, (e) => live && setError(explain(e))), 400);
    return () => { live = false; clearTimeout(t); };
  }, [text, valid, from.key]);
  const q = valid && quote?.for === `${from.key}:${text}` ? quote.q : null;

  async function send() {
    if (inFlight.current || !wallet || amount === null) return;
    inFlight.current = true;
    setError(null);
    try {
      setStage(`Switching to ${from.name}`);
      const account = await requestAccount(wallet.provider);
      if (account.toLowerCase() !== address.toLowerCase()) throw new Error(`Switch your wallet to ${shortAddress(address)}, the account you signed in with.`);
      await switchTo(wallet.provider, from);
      setStage("Step 1 of 2: allow this amount in your wallet");
      await ensureAllowance(wallet.provider, from, account, amount);
      const t = await api<{ id: string; burn: BurnArgs }>("/transfers", { body: { amount: text, from: from.key } });
      setStage("Step 2 of 2: confirm the transfer in your wallet");
      const hash = await sendBurn(wallet.provider, from, account, t.burn);
      // Saved before telling the server: if this tab closes now, the progress screen picks it up.
      localStorage.setItem(`everkeep.burn.${t.id}`, hash);
      void refresh();
      router.push(`/app/add/${t.id}`);
    } catch (e) {
      setError(explain(e));
      setStage(null);
      inFlight.current = false;
    }
  }

  return (
    <Page title={<>Move USDC <i className="it">to Solana</i></>} intro="Pick where your USDC is now. It arrives as the same real USDC in your own Solana wallet.">
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form className="space-y-5 rounded-card bg-white p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); if (q) void send(); }}>
          <fieldset disabled={!!stage}>
            <legend className="mb-2 text-[15px] font-medium">Your USDC, {shortAddress(address)}</legend>
            <div className="grid grid-cols-2 gap-2">
              {NETWORKS.map((n) => {
                const b = balances[n.key];
                return (
                  <label key={n.key} className="block cursor-pointer rounded-field bg-surface px-4 py-3 transition-colors has-checked:bg-pine has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf">
                    <input type="radio" name="from" className="sr-only" checked={from.key === n.key} onChange={() => { setChosen(n.key); setError(null); }} />
                    <span className="block text-sm opacity-80">{n.name}</span>
                    <span className="tnum mt-0.5 block text-lg font-medium">{!b ? "…" : b === "unavailable" ? "Unavailable" : formatUsd(b.usdc)}</span>
                  </label>
                );
              })}
            </div>
            {now === "unavailable" && <p className="mt-2 text-[15px] text-muted">We can&apos;t read {from.name} right now. <button type="button" onClick={load} className="min-h-11 font-semibold text-leaf-dark">Try again</button></p>}
          </fieldset>
          {bal?.gas === 0n && bal.usdc > 0n && <Notice tone="wait">You&apos;ll need a little {from.coin} on {from.name} to pay for sending. Everkeep pays to deliver it on Solana.</Notice>}
          <div>
            <Field label="Amount in USDC" inputMode="decimal" autoComplete="off" placeholder="200.00" value={text} disabled={!!stage} onChange={(e) => { setText(e.target.value); setError(null); }} hint={`From ${formatUsd(MIN_TRANSFER)}`} />
            {bal && bal.usdc > 0n && <button type="button" disabled={!!stage} className="mt-1 min-h-11 text-[15px] font-semibold text-leaf-dark" onClick={() => setText(toDecimal(bal.usdc))}>Move everything</button>}
          </div>
          {!data.capabilities.money && <NotOpen />}
          {tooMuch && <Notice tone="bad">You have {formatUsd(bal!.usdc)} on {from.name}.</Notice>}
          {error && <Notice tone="bad">{error}</Notice>}
          {wallets?.length === 0 && <Notice tone="wait">We can&apos;t find your wallet in this browser. Open Everkeep where MetaMask is installed. <Link className="font-semibold underline" href="/start">Get help</Link></Notice>}
          <Button type="submit" className="w-full" disabled={!q || !wallet} busy={!!stage}>{stage ?? (amount && valid ? `Move ${formatUsd(amount)}` : "Move USDC")}</Button>
        </form>
        <div className="rounded-card bg-white p-5 sm:p-7">
          <h2 className="text-xl font-medium">Before you confirm</h2>
          <dl className="mt-2">
            <Row label="You send">{amount ? formatUsd(amount) : "–"}</Row>
            <Row label="From">{from.name}</Row><Row label="To">{SOLANA.name}, {shortAddress(data.solanaAddress!)}</Row>
            <Row label="Transfer fee (Circle)">{q ? BigInt(q.fee) === 0n ? "Free" : `about ${toDecimal(BigInt(q.fee))} USDC` : "–"}</Row>
            <Row label="Everkeep fee">None</Row>
            <Row label="You receive at least">{q ? `${toDecimal(BigInt(q.minReceived))} USDC` : "–"}</Row>
            <Row label="SOL for network fees">{q ? BigInt(q.sponsoredLamports) > 0n ? `${toDecimal(BigInt(q.sponsoredLamports), 9)} SOL, on us` : "Not included" : "–"}</Row>
            <Row label="Usually takes">{q ? q.fast ? "Under 2 minutes" : "15 to 20 minutes" : "–"}</Row>
          </dl>
          <p className="mt-3 text-sm text-muted">Your wallet shows the {from.name} network fee separately. The transfer uses Circle&apos;s Cross-Chain Transfer Protocol, so you receive real USDC, not a wrapped version.</p>
        </div>
      </div>
      {data.transfers.length > 0 && <Section title="Your transfers"><ActivityList items={activityItems({ ...data, sends: [], sponsorships: [], cardTransactions: [], cardPayments: [], roundups: [], investments: [], allocations: [] })} /></Section>}
    </Page>
  );
}
