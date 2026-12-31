"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { useCallback, useEffect, useId, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { fromBase, gotWorse, type Order, percent, price, type Quote, showBase, terminal, TerminalError, toBase, type Token } from "@/lib/terminal";
import { useWalletPicker } from "./wallet";

type Balances = { lamports: string; usdc: string; token: string };
type Result = { kind: "done" | "unsure"; signature: string; text: string };
const b64 = { decode: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), encode: (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")) };
const scan = (sig: string) => `https://solscan.io/tx/${sig}`;

export function TradePanel({ token }: { token: Token }) {
  const { publicKey, signTransaction } = useWallet(), openPicker = useWalletPicker(), id = useId();
  const wallet = publicKey?.toBase58() ?? null, { mint, symbol, decimals } = token;
  const [side, setSide] = useState<"buy" | "sell">("buy"), [text, setText] = useState(""), [eligible, setEligible] = useState(false);
  const [bal, setBal] = useState<{ for: string; b: Balances | null } | null>(null);
  const [quote, setQuote] = useState<{ for: string; q?: Quote; error?: string } | null>(null);
  const [round, setRound] = useState(0), [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null), [result, setResult] = useState<Result | null>(null);

  const load = useCallback(async () => {
    if (!wallet) return;
    const key = `${wallet}:${mint}`;
    await api<Balances>(`/trade/balances?wallet=${wallet}&mint=${mint}`).then((b) => setBal({ for: key, b }), () => setBal((old) => (old?.for === key && old.b ? old : { for: key, b: null })));
  }, [wallet, mint]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const have = bal?.for === `${wallet}:${mint}` ? bal.b : null, unread = !!wallet && bal?.for === `${wallet}:${mint}` && !bal.b;
  const inDecimals = side === "buy" ? 2 : decimals, amount = toBase(text, inDecimals);
  const held = have && (side === "buy" ? BigInt(have.usdc) / 10_000n : BigInt(have.token));
  const wrong = !text ? null : amount === null ? (side === "buy" ? "Enter an amount in dollars, such as 25 or 25.50." : `Enter an amount with up to ${decimals} decimal places.`)
    : side === "buy" && (amount < 100n || amount > 1_000_000n) ? "Buys can be from $1 to $10,000."
    : amount === 0n ? "Enter an amount above zero."
    : held != null && amount > held ? `That's more than you have. This wallet holds ${side === "buy" ? `$${fromBase(held, 2)} in USDC` : `${showBase(held, decimals)} ${symbol}`}.` : null;
  const order: Order | null = wallet && amount && !wrong ? (side === "buy" ? { wallet, mint, side, usd: Number(fromBase(amount, 2)) } : { wallet, mint, side, amount: amount.toString() }) : null;
  const key = order ? JSON.stringify(order) : "";

  // Prices move, so the quote is refreshed while the form is idle.
  useEffect(() => {
    if (!key || stage) return;
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      let wait = 15_000;
      if (!document.hidden) {
        try { const { quote: q } = await terminal<{ quote: Quote }>("/quote", { body: JSON.parse(key), signal: stop.signal }); setQuote({ for: key, q }); }
        catch (e) { if (stop.signal.aborted) return; setQuote({ for: key, error: (e as Error).message }); wait = e instanceof TerminalError && e.status === 429 ? 60_000 : 20_000; }
      }
      if (!stop.signal.aborted) timer = setTimeout(ask, wait);
    };
    timer = setTimeout(ask, 400);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [key, stage, round]);

  const q = key && quote?.for === key ? quote.q : undefined, quoteError = key && quote?.for === key ? quote.error : undefined;
  const outDecimals = side === "buy" ? decimals : 6, outUnit = side === "buy" ? symbol : "USDC";
  const out = (v: string) => `${showBase(BigInt(v), outDecimals)} ${outUnit}`;
  // How far the quote sits from the listed price, fee included. Display only.
  const given = amount === null ? 0 : side === "buy" ? Number(fromBase(amount, 2)) : Number(fromBase(amount, decimals)) * (token.price ?? 0);
  const got = q ? Number(fromBase(BigInt(q.amountOut), outDecimals)) * (side === "buy" ? token.price ?? 0 : 1) : 0;
  const gap = q && given > 0 && got > 0 ? (got / given - 1) * 100 : null;
  const noSol = have && BigInt(have.lamports) === 0n;

  const reset = () => { setError(null); setResult(null); };
  async function trade() {
    if (!order || !q || !wallet) return;
    reset();
    if (!signTransaction) return setError("This wallet can't sign trades. Try Phantom, Solflare or Backpack.");
    let signature = "";
    try {
      setStage("Preparing your trade");
      const built = await terminal<{ transaction: string; fingerprint: string; quote: Quote }>("/build", { body: order });
      if (gotWorse(q, built.quote)) {
        setQuote({ for: key, q: { ...q, ...built.quote } });
        return setError("The price moved while we prepared your trade. Check the new amount, then try again.");
      }
      const tx = VersionedTransaction.deserialize(b64.decode(built.transaction)), before = b64.encode(tx.message.serialize());
      setStage("Approve it in your wallet");
      const signed = await signTransaction(tx);
      if (b64.encode(signed.message.serialize()) !== before) return setError("Your wallet changed the transaction, so it wasn't sent. Turn off any extra fee settings in your wallet, or try another one.");
      const mine = signed.message.staticAccountKeys.findIndex((k) => k.toBase58() === wallet);
      if (mine === 0) signature = bs58.encode(signed.signatures[0]);
      setStage("Sending to Solana");
      const sent = await terminal<{ signature: string }>("/submit", { body: { wallet, mint, signed_transaction: b64.encode(signed.serialize()), fingerprint: built.fingerprint }, timeout: 90_000 });
      setResult({ kind: "done", signature: sent.signature, text: side === "buy" ? `You bought ${symbol}.` : `You sold ${symbol}.` });
      setText("");
      void load(); setTimeout(load, 4000);
    } catch (e) {
      const x = e as Error;
      // Once signed and sent, no answer doesn't mean no trade.
      if (signature && x instanceof TerminalError && (x.status === 0 || x.status >= 500))
        setResult({ kind: "unsure", signature, text: `${x.status ? x.message : "We lost contact while sending."} Your trade may still have gone through. Check it on Solscan before trying again.` });
      else setError(/reject|denied|declin|cancel/i.test(x.message) && !(x instanceof TerminalError) ? "You declined the trade in your wallet. Nothing was sent." : x.message || "Something went wrong. Please try again.");
    } finally { setStage(null); setRound((r) => r + 1); }
  }

  const needsOk = side === "buy" && !!token.stock && !eligible;
  const chips = side === "buy" ? [["$10", "10"], ["$50", "50"], ["$100", "100"]] : held ? [[25n, "25%"], [50n, "50%"], [100n, "All"]].map(([p, l]) => [l as string, fromBase((held * (p as bigint)) / 100n, decimals)]) : [];
  return (
    <section aria-label={`Trade ${symbol}`} className="rounded-card bg-panel p-5">
      <div role="group" aria-label="Buy or sell" className="grid grid-cols-2 rounded-full bg-white/5 p-1">
        {(["buy", "sell"] as const).map((s) => <button key={s} type="button" disabled={!!stage} aria-pressed={side === s} onClick={() => { setSide(s); setText(""); reset(); }} className={`min-h-11 rounded-full font-semibold capitalize ${side === s ? "bg-white/15 text-white" : "text-fog hover:text-white"}`}>{s}</button>)}
      </div>
      <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void trade(); }}>
        <div>
          <div className="mb-1.5 flex justify-between gap-4 text-[15px]">
            <label htmlFor={id} className="font-medium">{side === "buy" ? "You pay" : "You sell"}</label>
            {wallet && <span className="tnum text-fog">{have ? `Balance ${side === "buy" ? `$${fromBase(BigInt(have.usdc) / 10_000n, 2)}` : showBase(BigInt(have.token), decimals)}` : unread ? <button type="button" onClick={load} className="underline underline-offset-2">Balance unavailable, retry</button> : "Balance …"}</span>}
          </div>
          <div className="flex h-14 items-center rounded-field bg-white/5 px-4 ring-1 ring-edge ring-inset focus-within:outline-2 focus-within:outline-(--accent)">
            <input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={text} disabled={!!stage} aria-invalid={!!wrong} aria-describedby={`${id}-m`} onChange={(e) => { setText(e.target.value.replace(",", ".")); reset(); }} className="tnum min-w-0 flex-1 bg-transparent text-xl font-medium outline-none placeholder:text-fog/60" />
            <span className="pl-3 font-medium text-fog">{side === "buy" ? "USDC" : symbol}</span>
          </div>
          {chips.length > 0 && <div className="mt-2 flex gap-2">{chips.map(([label, v]) => <button key={label} type="button" disabled={!!stage} onClick={() => { setText(v); reset(); }} className="min-h-10 flex-1 rounded-full bg-white/5 text-sm font-semibold hover:bg-white/10">{label}</button>)}</div>}
          <p id={`${id}-m`} role={wrong ? "alert" : undefined} className="mt-2 text-sm text-down empty:hidden">{wrong}</p>
        </div>
        {key && (
          <dl aria-live="polite" className="tnum space-y-2.5 border-t border-edge pt-4 text-[15px]">
            {quoteError ? <div className="text-down">{quoteError}</div> : ([
              ["You get about", q ? out(q.amountOut) : "…"],
              ["At least", q ? (q.minAmountOut ? out(q.minAmountOut) : "–") : "…"],
              ["Fee, included", q ? (q.feeOut ? `$${Number(fromBase(BigInt(q.feeOut), 6)).toFixed(BigInt(q.feeOut) < 10_000n ? 4 : 2)}` : "–") : "…"],
              ["Compared with market price", q ? percent(gap) : "…"],
              ...(q?.route?.length ? [["Route", [...new Set(q.route)].join(", ")]] : []),
            ] as string[][]).map(([k, v], i) => <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-fog">{k}</dt><dd className={`text-right ${i === 0 ? "font-semibold" : ""}`}>{v}</dd></div>)}
          </dl>
        )}
        {gap !== null && gap < -5 && <p role="alert" className="rounded-field bg-gold/10 px-4 py-3 text-[15px] text-gold">This trade gets you {Math.abs(gap).toFixed(1)}% less than the market price. A smaller amount may do better.</p>}
        {noSol && <p className="rounded-field bg-gold/10 px-4 py-3 text-[15px] text-gold">This wallet has no SOL. Add a little to pay Solana&apos;s network fee.</p>}
        {token.verifiedByJupiter === false && side === "buy" && <p className="text-sm text-gold">This token isn&apos;t verified. Anyone can copy a name, so check the address.</p>}
        {token.stock && side === "buy" && <label className="flex cursor-pointer gap-3 text-[15px]"><input type="checkbox" checked={eligible} onChange={(e) => setEligible(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-(--accent)" /><span>I&apos;m not a US person, and tokenized stocks are allowed where I live. I understand this isn&apos;t the same as owning the share.</span></label>}
        {wallet
          ? <button type="submit" disabled={!q || !!stage || needsOk} className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-(--accent) px-5 font-semibold text-(--on-accent) hover:opacity-90 disabled:opacity-45">{stage && <Loader2 className="size-4 animate-spin" aria-hidden />}{stage ?? `${side === "buy" ? "Buy" : "Sell"} ${symbol}`}</button>
          : <button type="button" onClick={openPicker} className="min-h-13 w-full rounded-full bg-(--accent) px-5 font-semibold text-(--on-accent) hover:opacity-90">Connect wallet</button>}
        {error && <p role="alert" className="rounded-field bg-down/10 px-4 py-3 text-[15px] text-down">{error}</p>}
        {result && (
          <div role="status" className={`rounded-field px-4 py-3 text-[15px] ${result.kind === "done" ? "bg-up/10 text-up" : "bg-gold/10 text-gold"}`}>
            <p>{result.text}</p>
            <a href={scan(result.signature)} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-2">View on Solscan<ExternalLink className="size-4" aria-hidden /></a>
            <p className="font-mono text-xs break-all opacity-80">{result.signature}</p>
          </div>
        )}
      </form>
      {token.price != null && <p className="tnum mt-4 text-center text-sm text-fog">1 {symbol} = {price(token.price)}</p>}
    </section>
  );
}
