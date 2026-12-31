"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityList, activityItems } from "@/components/activity";
import { NotOpen } from "@/components/demo";
import { useOverview } from "@/components/overview";
import { Button, Field, Notice, Page, Row, Section, shortAddress } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { BASE, MIN_TRANSFER, SOLANA } from "@/lib/chains";
import { baseBalances, type BurnArgs, discoverWallets, ensureAllowance, type EvmWallet, onBase, requestAccount, sendBurn, switchToBase } from "@/lib/evm";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";

type Quote = { fast: boolean; fee: string; maxFee: string; minReceived: string; destination: string; sponsoredLamports: string };

export default function AddMoney() {
  const { data, refresh } = useOverview();
  const router = useRouter();
  const base = data.baseAddress as `0x${string}`;
  const [bal, setBal] = useState<{ usdc: bigint; eth: bigint } | null>(null);
  const [balError, setBalError] = useState(false);
  const [wallets, setWallets] = useState<EvmWallet[] | null>(null);
  const [right, setRight] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [quote, setQuote] = useState<{ for: string; q: Quote } | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const amount = parseUsd(text);
  const wallet = wallets?.find((w) => w.rdns === localStorage.getItem("everkeep.evm")) ?? wallets?.[0];

  const load = useCallback(() => baseBalances(base).then((b) => { setBal(b); setBalError(false); }, () => setBalError(true)), [base]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => discoverWallets(setWallets), []);
  useEffect(() => { if (wallet) onBase(wallet.provider).then(setRight, () => setRight(null)); }, [wallet]);

  const tooMuch = amount !== null && bal !== null && amount > bal.usdc;
  const valid = amount !== null && amount >= MIN_TRANSFER && !tooMuch && data.capabilities.money;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    const t = setTimeout(() => api<Quote>(`/transfers/quote?amount=${encodeURIComponent(text.trim())}`).then(
      (q) => { if (live) { setQuote({ for: text, q }); setError(null); } }, (e) => live && setError(explain(e))), 400);
    return () => { live = false; clearTimeout(t); };
  }, [text, valid]);
  const q = valid && quote?.for === text ? quote.q : null;

  async function send() {
    if (inFlight.current || !wallet || amount === null) return;
    inFlight.current = true;
    setError(null);
    try {
      setStage(`Switching to ${BASE.name}`);
      const account = await requestAccount(wallet.provider);
      if (account.toLowerCase() !== base.toLowerCase()) throw new Error(`Switch your wallet to ${shortAddress(base)}, the account you signed in with.`);
      await switchToBase(wallet.provider);
      setRight(true);
      setStage("Step 1 of 2: allow this amount in your wallet");
      await ensureAllowance(wallet.provider, account, amount);
      const t = await api<{ id: string; burn: BurnArgs }>("/transfers", { body: { amount: text } });
      setStage("Step 2 of 2: confirm the transfer in your wallet");
      const hash = await sendBurn(wallet.provider, account, t.burn);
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
    <Page title={<>Move USDC <i className="it">to Solana</i></>} intro="Send USDC from Base and receive the same native USDC in your own Solana wallet.">
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form className="space-y-5 rounded-card bg-white p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); if (q) void send(); }}>
          <div className="rounded-field bg-[linear-gradient(160deg,#dff5e8,#b9e6cd)] p-5">
            <p className="text-sm text-pine">Available on {BASE.name}, {shortAddress(base)}</p>
            <p className="tnum mt-1 text-4xl font-medium">{bal ? formatUsd(bal.usdc) : balError ? "Unavailable" : "…"}</p>
            {balError && <button type="button" onClick={load} className="mt-2 min-h-11 font-semibold text-leaf-dark">Try again</button>}
          </div>
          {right === false && wallet && <Notice tone="wait">Your wallet is on a different network. <button type="button" className="font-semibold underline" onClick={() => switchToBase(wallet.provider).then(() => setRight(true), (e) => setError(explain(e)))}>Switch to {BASE.name}</button></Notice>}
          {bal?.eth === 0n && <Notice tone="wait">You&apos;ll need a little ETH on {BASE.name} to pay for sending. Fees on Solana are covered for new transfers that qualify.</Notice>}
          <div>
            <Field label="Amount in USDC" inputMode="decimal" autoComplete="off" placeholder="200.00" value={text} disabled={!!stage} onChange={(e) => { setText(e.target.value); setError(null); }} hint={`From ${formatUsd(MIN_TRANSFER)}`} />
            {bal && bal.usdc > 0n && <button type="button" disabled={!!stage} className="mt-1 min-h-11 text-[15px] font-semibold text-leaf-dark" onClick={() => setText(toDecimal(bal.usdc))}>Move everything</button>}
          </div>
          {!data.capabilities.money && <NotOpen />}
          {tooMuch && <Notice tone="bad">You have {formatUsd(bal!.usdc)} on {BASE.name}.</Notice>}
          {error && <Notice tone="bad">{error}</Notice>}
          {wallets?.length === 0 && <Notice tone="wait">We can&apos;t find your wallet in this browser. Open Everkeep where MetaMask is installed. <Link className="font-semibold underline" href="/start">Get help</Link></Notice>}
          <Button type="submit" className="w-full" disabled={!q || !wallet} busy={!!stage}>{stage ?? (amount && valid ? `Move ${formatUsd(amount)}` : "Move USDC")}</Button>
        </form>
        <div className="rounded-card bg-white p-5 sm:p-7">
          <h2 className="text-xl font-medium">Before you confirm</h2>
          <dl className="mt-2">
            <Row label="You send">{amount ? formatUsd(amount) : "–"}</Row>
            <Row label="From">{BASE.name}</Row><Row label="To">{SOLANA.name}, {shortAddress(data.solanaAddress!)}</Row>
            <Row label="Transfer fee (Circle)">{q ? BigInt(q.fee) === 0n ? "Free" : `about ${toDecimal(BigInt(q.fee))} USDC` : "–"}</Row>
            <Row label="Everkeep fee">None</Row>
            <Row label="You receive at least">{q ? `${toDecimal(BigInt(q.minReceived))} USDC` : "–"}</Row>
            <Row label="SOL for network fees">{q ? BigInt(q.sponsoredLamports) > 0n ? `${toDecimal(BigInt(q.sponsoredLamports), 9)} SOL, on us` : "Not included" : "–"}</Row>
            <Row label="Usually takes">{q ? q.fast ? "Under 2 minutes" : "15 to 20 minutes" : "–"}</Row>
          </dl>
          <p className="mt-3 text-sm text-muted">Your wallet shows the {BASE.name} network fee separately. The transfer uses Circle&apos;s Cross-Chain Transfer Protocol, so you receive real USDC, not a wrapped version.</p>
        </div>
      </div>
      {data.transfers.length > 0 && <Section title="Your transfers"><ActivityList items={activityItems({ ...data, sponsorships: [], cardTransactions: [], cardPayments: [], roundups: [], investments: [], allocations: [] })} /></Section>}
    </Page>
  );
}
