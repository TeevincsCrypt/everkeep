"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useOverview } from "@/components/overview";
import { Button, ButtonLink, Field, Notice, Page } from "@/components/ui";
import { api, ApiError, explain } from "@/lib/api";
import { network, solanaTxUrl, sourceTxUrl } from "@/lib/chains";
import { formatUsd, toDecimal } from "@/lib/money";
import type { Transfer } from "@/lib/types";

type State = { transfer: Transfer; sponsorship: { status: string; lamports: string; signature: string | null } | null; delayed: boolean };
const order = ["burn_submitted", "awaiting_attestation", "minting", "completed"];
const isHash = (s: string) => /^0x[0-9a-fA-F]{64}$/.test(s.trim());

export default function TransferProgress() {
  const { id } = useParams<{ id: string }>();
  const { refresh } = useOverview();
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState("");
  const done = useRef(false);

  const poll = useCallback(async () => {
    try {
      const saved = localStorage.getItem(`everkeep.burn.${id}`);
      if (saved) {
        await api(`/transfers/${id}/burn`, { body: { hash: saved } }).then(() => localStorage.removeItem(`everkeep.burn.${id}`), (e) => {
          // 409 means it's already recorded further along; anything else is retried.
          if (e instanceof ApiError && e.status === 409) localStorage.removeItem(`everkeep.burn.${id}`);
          else throw e;
        });
      }
      const s = await api<State>(`/transfers/${id}/advance`, { method: "POST" });
      setState(s);
      setError(null);
      const settled = s.transfer.status === "completed" && (!s.sponsorship || ["confirmed", "failed"].includes(s.sponsorship.status));
      if (s.transfer.status === "completed" && !done.current) { done.current = true; void refresh(); }
      return settled || ["failed", "awaiting_signature"].includes(s.transfer.status);
    } catch (e) {
      setError(explain(e));
      return e instanceof ApiError && e.status === 404;
    }
  }, [id, refresh]);

  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout>;
    const loop = async () => { if (!(await poll()) && live) timer = setTimeout(loop, 4000); };
    timer = setTimeout(loop, 0);
    return () => { live = false; clearTimeout(timer); };
  }, [poll, round]);

  const t = state?.transfer;
  if (!t) return <Page title="Your transfer">{error ? <Notice tone="bad">{error}</Notice> : <div className="h-64 animate-pulse rounded-card bg-surface" />}</Page>;
  const at = order.indexOf(t.status);
  const sp = state.sponsorship;
  const from = network(t.source_chain).name;
  const steps = [
    { title: `Sent from ${from}`, busy: `Waiting for ${from} to confirm`, link: t.burn_tx ? sourceTxUrl(t.source_chain, t.burn_tx) : null },
    { title: "Verified by Circle", busy: "Circle is verifying the transfer", link: null },
    { title: "Arrived on Solana", busy: "Everkeep is delivering it and paying the Solana fee", link: t.mint_tx ? solanaTxUrl(t.mint_tx) : null },
  ];
  if (t.status === "awaiting_signature")
    return (
      <Page title="This transfer wasn't sent">
        <div className="max-w-xl space-y-5 rounded-card bg-white p-6 sm:p-8">
          <Notice tone={t.error ? "bad" : "plain"}>{t.error ?? `Nothing has left your wallet for this ${formatUsd(t.amount)} transfer as far as we can see.`}</Notice>
          <ButtonLink href="/app/add">Start a new transfer</ButtonLink>
          <form className="space-y-3 pt-4" onSubmit={async (e) => { e.preventDefault(); try { await api(`/transfers/${id}/burn`, { body: { hash: hash.trim() } }); setRound((r) => r + 1); } catch (x) { setError(explain(x)); } }}>
            <Field label="Already confirmed it in your wallet?" placeholder="0x…" value={hash} onChange={(e) => setHash(e.target.value)} hint="Paste the transaction hash from your wallet's activity and we'll pick it up." />
            {error && <Notice tone="bad">{error}</Notice>}
            <Button type="submit" look="quiet" disabled={!isHash(hash)}>Track this transaction</Button>
          </form>
        </div>
      </Page>
    );
  return (
    <Page title={t.status === "completed" ? `${formatUsd(t.received_amount!)} is on Solana` : `Moving ${formatUsd(t.amount)}`}
      intro={t.status === "completed" ? "It's in your own wallet. Next, decide how much is for spending and how much is for investing." : "You can close this page. We'll keep going and it will be here when you return."}>
      <div className="max-w-xl space-y-6">
        <ol aria-live="polite" className="rounded-card bg-white p-6 sm:p-8">
          {steps.map((s, i) => {
            const complete = at > i, active = at === i;
            return (
              <li key={s.title} className="relative flex gap-4 pb-8 last:pb-0">
                {i < 2 && <span className={`absolute top-9 bottom-1 left-[17px] w-0.5 ${complete ? "bg-leaf" : "bg-line"}`} aria-hidden />}
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${complete ? "bg-leaf text-white" : active ? "bg-mint text-leaf-dark" : "bg-surface text-muted"}`}>
                  {complete ? <Check className="size-5" /> : active ? <Loader2 className="size-5 animate-spin" /> : i + 1}
                </span>
                <div className="pt-1.5">
                  <p className={complete || active ? "font-semibold" : "text-muted"}>{active ? s.busy : s.title}</p>
                  {s.link && <a href={s.link} target="_blank" rel="noreferrer" className="text-[15px] text-muted underline underline-offset-2">View receipt</a>}
                </div>
              </li>
            );
          })}
        </ol>
        {(state.delayed || error) && t.status !== "completed" && <Notice tone="wait">This is taking longer than usual. Your USDC is safe, and we&apos;ll keep trying.</Notice>}
        {t.status === "failed" && <Notice tone="bad">{t.error ?? "This transfer failed."}</Notice>}
        {t.status === "completed" && (
          <>
            {sp && <Notice tone={sp.status === "confirmed" ? "good" : "plain"}>{sp.status === "confirmed" ? `We also added ${toDecimal(BigInt(sp.lamports), 9)} SOL so you can pay Solana's network fees.` : sp.status === "failed" ? "We couldn't add SOL for network fees this time. Your USDC isn't affected." : "Adding a little SOL for network fees…"}</Notice>}
            <div className="flex flex-wrap gap-3"><ButtonLink href="/app/allocate">Allocate it</ButtonLink><ButtonLink look="quiet" href="/app">Go to home</ButtonLink></div>
          </>
        )}
      </div>
    </Page>
  );
}
