"use client";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Button, Field, Notice, Page, Row, Section } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { solanaTxUrl } from "@/lib/chains";
import { isExactSend } from "@/lib/check-send";
import { formatUsd, parseUsd, toDecimal } from "@/lib/money";
import { signTransaction } from "@/lib/sign";
import { summarize } from "@/lib/types";

const sources = { wallet: "Not allocated", spending: "Spending", investment: "Investing", change: "Change Vault" } as const;
type Source = keyof typeof sources;
type Review = { id: string; openingCost: string; neverUsed: boolean; to: string; amount: bigint; source: Source };
type Result = { status: string; signature: string; error: string | null; amount: bigint; to: string };

export default function SendPage() {
  const { data, refresh } = useOverview();
  const s = summarize(data);
  const free = s.unallocated === null ? null : BigInt(data.wallet!.usdc) - s.earmarked;
  // A reserve can only be sent as far as the wallet really covers it.
  const available = (k: Source) => {
    if (free === null) return 0n;
    if (k === "wallet") return s.unallocated ?? 0n;
    const own = BigInt(data.ledger[k]), covered = free < 0n ? own + free : own;
    return covered > 0n ? covered : 0n;
  };
  const [picked, setPicked] = useState<Source | null>(null);
  const source = picked ?? (Object.keys(sources) as Source[]).find((k) => available(k) > 0n) ?? "wallet";
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [pw, setPw] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const amount = parseUsd(text), max = available(source);
  const ok = !!to.trim() && amount !== null && amount >= 10_000n && amount <= max;
  const edit = (fn: () => void) => { fn(); key.current = null; setError(null); };
  const moving = data.ledger.send_transit !== "0";
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [moving, refresh]);

  const run = async (e: FormEvent, fn: () => Promise<void>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await fn(); } catch (x) { setError(explain(x)); }
    setBusy(false);
  };
  const check = (e: FormEvent) => run(e, async () => {
    key.current ??= crypto.randomUUID();
    const p = { to: to.trim(), amount: amount!, source };
    const r = await api<{ id: string; openingCost: string; neverUsed: boolean }>("/sends", { body: { to: p.to, amount: text, source, key: key.current } });
    setReview({ ...r, ...p });
  });
  const approve = (e: FormEvent) => run(e, async () => {
    const r = review!;
    const { transaction } = await api<{ transaction: string }>(`/sends/${r.id}`, { body: { action: "build" } });
    if (!isExactSend(transaction, { owner: data.solanaAddress!, to: r.to, amount: r.amount })) throw new Error("This doesn't match what you entered, so nothing was signed or sent.");
    const signed = await signTransaction(transaction, data.solanaAddress!, data.solanaWalletType!, pw);
    const done = await api<{ status: string; signature: string; error: string | null }>(`/sends/${r.id}`, { body: { action: "submit", transaction: signed } });
    setResult({ ...done, amount: r.amount, to: r.to });
    setReview(null); setPw(""); setTo(""); setText(""); key.current = null;
    await refresh();
  });

  // Follows a slow one through to its real ending.
  const live = result && data.sends.find((x) => x.signature === result.signature);
  const status = live?.status ?? result?.status;
  const usdc = (v: bigint) => `${toDecimal(v)} USDC`;
  const history = activityItems({ ...data, transfers: [], sponsorships: [], cardTransactions: [], cardPayments: [], roundups: [], investments: [], allocations: [] });

  return (
    <Page title={<>Send <i className="it">money</i></>} intro="Send USDC from your wallet to any Solana address: a friend, an exchange or another wallet of yours.">
      {result && <div className="mb-3">
        {status === "completed" ? <Notice tone="good">{usdc(result.amount)} sent. <a className="font-semibold underline underline-offset-2" href={solanaTxUrl(result.signature)} target="_blank" rel="noreferrer">See the receipt</a></Notice>
          : status === "failed" ? <Notice tone="bad">{live?.error ?? result.error}</Notice>
            : <Notice tone="wait">{usdc(result.amount)} is being sent. This usually takes a few seconds, but can take a couple of minutes. Please don&apos;t send it again.</Notice>}
      </div>}
      {review ? (
        <form onSubmit={approve} className="space-y-5 rounded-card bg-white p-6 sm:p-7 [&>*]:max-w-lg">
          <h2 className="text-2xl font-medium">Check before you send</h2>
          <dl>
            <Row label="They get">{usdc(review.amount)}</Row>
            <Row label="Taken from">{sources[review.source]}</Row>
            <Row label="Network fee">Paid by Everkeep</Row>
            {review.openingCost !== "0" && <Row label="Opening their USDC account">{toDecimal(BigInt(review.openingCost), 9)} SOL, paid by you</Row>}
          </dl>
          <div><p className="text-muted">To this Solana address</p><p className="mt-1 rounded-field bg-surface p-4 font-mono text-[15px] break-all">{review.to}</p></div>
          {review.neverUsed && <Notice tone="wait">This address has never been used on Solana. That&apos;s normal for a new wallet, but check it carefully.</Notice>}
          <p className="text-[15px] text-muted">Compare the whole address with the one you were given. Once it&apos;s sent, nobody can bring it back, including Everkeep.</p>
          {data.solanaWalletType === "everkeep" && <Field label="Wallet password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" className="grow" busy={busy} disabled={data.solanaWalletType === "everkeep" && !pw}>Approve and send</Button>
            <Button look="quiet" disabled={busy} onClick={() => { setReview(null); setPw(""); setError(null); }}>Back</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={(e) => { if (ok) void check(e); else e.preventDefault(); }} className="space-y-6 rounded-card bg-white p-6 sm:p-7 [&>*]:max-w-lg">
          <Field label="Solana address" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={to} onChange={(e) => edit(() => setTo(e.target.value))} hint="Sending to an exchange? Use its deposit address for USDC on Solana. If it also asks for a memo, don't send from here: Everkeep can't add one yet." />
          <fieldset>
            <legend className="mb-2 text-[15px] font-medium">Take it from</legend>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(sources) as Source[]).map((k) => (
                <label key={k} className={`flex items-start gap-3 rounded-field bg-surface p-4 has-checked:bg-mint ${available(k) ? "cursor-pointer" : "opacity-50"}`}>
                  <input type="radio" name="source" className="mt-1 size-4 shrink-0 accent-leaf" disabled={!available(k)} checked={source === k} onChange={() => edit(() => setPicked(k))} />
                  <span className="min-w-0"><span className="block font-semibold">{sources[k]}</span><span className="tnum block text-[15px] text-muted">{free === null ? "Unavailable" : formatUsd(available(k))}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Field label="Amount in USDC" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} onChange={(e) => edit(() => setText(e.target.value))} />
            <button type="button" className="mt-1 min-h-11 text-[15px] font-semibold text-leaf-dark" onClick={() => edit(() => setText(toDecimal(max)))}>Send the full amount</button>
          </div>
          {free === null && <Notice tone="bad">We can&apos;t read your Solana wallet right now, so sending is off for a moment.</Notice>}
          {free !== null && amount !== null && amount > max && <Notice tone="bad">That&apos;s more than the {formatUsd(max)} available there.</Notice>}
          {error && <Notice tone="bad">{error}</Notice>}
          <Button type="submit" className="w-full" busy={busy} disabled={!ok}>Review</Button>
          <p className="text-sm text-muted">Money on your virtual card can&apos;t be sent from here. The card provider holds that balance.</p>
        </form>
      )}
      {history.length > 0 && <Section title="Sent"><ActivityList items={history} /></Section>}
    </Page>
  );
}
