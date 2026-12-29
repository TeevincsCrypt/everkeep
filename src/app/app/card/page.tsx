"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Eye, KeyRound, Plus, Smartphone, Snowflake } from "lucide-react";
import { ActivityList, activityItems } from "@/components/activity";
import { useOverview } from "@/components/overview";
import { Button, Dialog, Empty, Field, Notice, Page, Pill, Row, Section } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { formatUsd, parseUsd } from "@/lib/money";
import { signTransaction } from "@/lib/sign";
import type { Card, CardPayment } from "@/lib/types";

type Pricing = { issue: string; feePercent: number; fixedFee: string; topupMin: string; firstMin: string; mode: "test" | "live" };
type Panel = "pay" | "details" | "codes" | "wallet" | null;

export default function CardPage() {
  const { data, refresh } = useOverview();
  const card = data.cards.find((c) => c.status !== "failed");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = activityItems({ ...data, transfers: [], sponsorships: [], roundups: [], investments: [], allocations: [] });
  const open = data.cardPayments.find((p) => ["sending", "paid", "needs_review"].includes(p.status));
  const waiting = !!open || !!card?.activation_pending;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  if (!data.capabilities.cards)
    return <Page title="Virtual card"><Empty title="Cards aren't switched on yet">Everkeep&apos;s card programme is being connected. Your USDC, allocations and Change Vault work in the meantime.</Empty></Page>;

  async function freeze() {
    setBusy(true);
    setError(null);
    try { await api(`/card/${card!.id}`, { body: { action: card!.frozen ? "unfreeze" : "freeze", key: crypto.randomUUID() } }); await refresh(); } catch (e) { setError(explain(e)); }
    setBusy(false);
  }
  const ready = card && !card.activation_pending;
  return (
    <Page title="Virtual card" intro="Pay online, or with Apple Pay and Google Pay. Your card balance is held by the card provider, separately from your own wallet.">
      <div className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        {open?.status === "needs_review" && <Notice tone="bad">Your {formatUsd(open.pay_amount)} payment arrived, but the card step didn&apos;t complete. We&apos;ve been alerted and need to put this right.</Notice>}
        {open && open.status !== "needs_review" && <Notice tone="wait">{open.purpose === "card" ? "Your card is being made" : `${formatUsd(open.amount)} is being added to your card`}. This usually takes about a minute, but can take up to an hour.</Notice>}
      </div>
      {!card ? !open && (
        <div className="grid items-center gap-8 md:grid-cols-2"><Face /><div><h2 className="text-2xl font-semibold">Get your virtual card</h2><p className="mt-2 text-muted">Pay for it from the USDC you set aside for spending. You need a mobile number, and your first top-up is at least $10.</p><Button className="mt-6" onClick={() => setPanel("pay")}>Get your card</Button></div></div>
      ) : (
        <div className="mt-4 grid items-start gap-8 md:grid-cols-2">
          <Face card={card} />
          <div>
            <div className="flex items-center gap-3"><p className="text-muted">Card balance</p><Pill tone={card.activation_pending ? "wait" : card.frozen ? "plain" : "good"}>{card.activation_pending ? "Switching on" : card.frozen ? "Frozen" : card.status === "active" ? "Active" : card.status}</Pill>{!card.livemode && <Pill tone="wait">Test card</Pill>}</div>
            <p className="tnum mt-1 text-[40px] leading-none font-semibold">{card.provider_balance === null ? "–" : formatUsd(card.provider_balance)}</p>
            {card.activation_pending && <p className="mt-3 text-muted">New cards switch on a few minutes after the first top-up. You&apos;ll see the details here when it&apos;s ready.</p>}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button onClick={() => setPanel("pay")} disabled={card.frozen || !!open}><Plus className="size-4" />Top up</Button>
              <Button look="quiet" disabled={!ready} onClick={() => setPanel("details")}><Eye className="size-4" />Details</Button>
              <Button look="quiet" disabled={!ready} busy={busy} onClick={freeze}><Snowflake className="size-4" />{card.frozen ? "Unfreeze" : "Freeze"}</Button>
              <Button look="quiet" disabled={!ready} onClick={() => setPanel("codes")}><KeyRound className="size-4" />Codes</Button>
              <Button look="soft" className="col-span-2" disabled={!ready || card.frozen} onClick={() => setPanel("wallet")}><Smartphone className="size-4" />Add to Apple Pay or Google Pay</Button>
            </div>
          </div>
        </div>
      )}
      {card && !card.livemode && <TestTools card={card} />}
      <Section title="Card activity">{items.length ? <ActivityList items={items} /> : <Empty title="No card activity yet">Purchases, refunds and top-ups will appear here.</Empty>}</Section>
      <Dialog open={panel === "pay"} onClose={() => setPanel(null)} title={card ? "Top up your card" : "Get your card"}><Pay card={card} onDone={() => setPanel(null)} /></Dialog>
      {card && <>
        <Dialog open={panel === "details"} onClose={() => setPanel(null)} title="Card details"><Details id={card.id} /></Dialog>
        <Dialog open={panel === "codes"} onClose={() => setPanel(null)} title="Verification codes"><Codes id={card.id} /></Dialog>
        <Dialog open={panel === "wallet"} onClose={() => setPanel(null)} title="Add to your phone"><WalletLink id={card.id} /></Dialog>
      </>}
    </Page>
  );
}

function Face({ card }: { card?: Card }) {
  return (
    <div className={`relative flex aspect-[1.586] w-full max-w-[420px] flex-col justify-between overflow-hidden rounded-[18px] bg-pine p-6 text-paper ${card?.frozen ? "opacity-60" : ""}`}>
      <svg viewBox="0 0 400 252" className="absolute inset-0 size-full" aria-hidden><path d="M400 40C300 60 270 150 160 170S20 200 0 252h400z" fill="#1b4a3a" /><path d="M400 120c-70 10-110 70-190 84S70 230 50 252h350z" fill="#256349" /></svg>
      <span className="relative flex justify-between"><b className="text-lg font-semibold">Everkeep</b><span className="text-sm text-mint">Virtual card</span></span>
      <span className="tnum relative text-lg tracking-[0.12em]">•••• {card?.last_four ?? "••••"}</span>
    </div>
  );
}

function Pay({ card, onDone }: { card?: Card; onDone: () => void }) {
  const { data, refresh } = useOverview();
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [text, setText] = useState("50");
  const [phone, setPhone] = useState("+");
  const [pw, setPw] = useState("");
  const [id, setId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  useEffect(() => { api<Pricing>("/card/pricing").then(setPricing, (e) => setError(explain(e))); }, []);
  const amount = parseUsd(text);
  const min = pricing ? BigInt(card ? pricing.topupMin : pricing.firstMin) : 0n;
  const quote: CardPayment | undefined = data.cardPayments.find((p) => p.id === id);
  const spending = BigInt(data.ledger.spending);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(explain(e)); await refresh(); } setBusy(false); };

  const price = () => run(async () => {
    key.current ??= crypto.randomUUID();
    const r = await api<{ id: string }>("/card/payments", { body: { key: key.current, amount: text, ...(card ? { purpose: "topup", cardId: card.id } : { purpose: "card", phone }) } });
    await refresh();
    setId(r.id);
  });
  const pay = () => run(async () => {
    if (!quote!.livemode) await api(`/card/payments/${id}`, { body: { action: "simulate" } });
    else {
      const { transaction } = await api<{ transaction: string }>(`/card/payments/${id}`, { body: { action: "build" } });
      const signed = await signTransaction(transaction, data.solanaAddress!, data.solanaWalletType!, pw);
      await api(`/card/payments/${id}`, { body: { action: "submit", transaction: signed } });
    }
    await refresh();
    onDone();
  });

  if (quote) {
    const total = BigInt(quote.pay_amount), load = BigInt(quote.amount), ours = BigInt(quote.partner_fee ?? 0), short = quote.livemode && spending < total;
    return (
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void pay(); }}>
        <dl><Row label="Goes on your card">{formatUsd(load)}</Row>
          {!card && pricing && <Row label="New card">{formatUsd(pricing.issue)}</Row>}
          <Row label="Card provider top-up fee">{formatUsd(total - load - ours - (card || !pricing ? 0n : BigInt(pricing.issue)))}</Row>
          <Row label="Everkeep fee">{ours ? formatUsd(ours) : "None"}</Row>
          <Row label={<b className="font-semibold text-ink">Total in USDC</b>}>{formatUsd(total)}</Row></dl>
        {quote.livemode ? <p className="text-[15px] text-muted">Paid from your spending money ({formatUsd(spending)}). Once paid, this becomes a prepaid balance held by the card provider.</p>
          : <Notice tone="wait">Test mode: this payment is simulated by the card provider. No USDC leaves your wallet and the card can&apos;t make real purchases.</Notice>}
        {short && <Notice tone="bad">You need {formatUsd(total - spending)} more in spending. <Link href="/app/allocate" className="font-semibold underline">Set more aside</Link></Notice>}
        {quote.livemode && data.solanaWalletType === "everkeep" && <Field label="Wallet password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" className="w-full" busy={busy} disabled={short || quote.status !== "awaiting_payment"}>{quote.livemode ? `Approve and pay ${formatUsd(total)}` : "Simulate payment"}</Button>
      </form>
    );
  }
  return (
    <form className="space-y-4" onChange={() => { key.current = null; }} onSubmit={(e) => { e.preventDefault(); void price(); }}>
      <Field label="Amount to put on the card" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} hint={pricing ? `At least ${formatUsd(min)}. Provider fee ${pricing.feePercent}%${card ? "" : `, plus ${formatUsd(pricing.issue)} for the card`}.` : "Getting today's prices…"} />
      {!card && <Field label="Your mobile number" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} hint="With country code. It's sent to the card provider to register your card; Everkeep doesn't store it." />}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" className="w-full" busy={busy} disabled={!pricing || !amount || amount < min || (!card && phone.length < 8)}>See total</Button>
    </form>
  );
}

function useAsk<T>(id: string, action: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    api<T>(`/card/${id}`, { body: { action, key: crypto.randomUUID() } }).then((data) => setState({ data }), (e) => setState({ error: explain(e) }));
  }, [id, action]);
  return state;
}
function Details({ id }: { id: string }) {
  const { data: d, error } = useAsk<{ name: string | null; number: string | null; cvv: string | null; expiry: string | null; billingAddress: string | null; detailsUrl: string | null }>(id, "reveal");
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (!d) return <p className="text-muted">Loading your card details…</p>;
  if (d.detailsUrl) return <><p className="mb-4 text-muted">The card provider shows these on its own secure page. The link works once.</p><Button onClick={() => window.open(d.detailsUrl!, "_blank", "noopener,noreferrer")}>Open secure page</Button></>;
  return <dl><Row label="Number">{d.number?.replace(/(.{4})(?=.)/g, "$1 ")}</Row><Row label="Expires">{d.expiry}</Row><Row label="Security code">{d.cvv}</Row>{d.name && <Row label="Name">{d.name}</Row>}{d.billingAddress && <Row label="Billing address">{d.billingAddress}</Row>}</dl>;
}
function Codes({ id }: { id: string }) {
  const { data, error } = useAsk<{ codes: { code: string; kind?: string; received_at?: string }[] }>(id, "codes");
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (!data) return <p className="text-muted">Checking for codes…</p>;
  if (!data.codes.length) return <p className="text-muted">No codes in the last 30 minutes. When a shop asks you to verify a payment, the code appears here.</p>;
  return <><ul className="space-y-3">{data.codes.map((c, i) => <li key={i} className="tnum rounded-[10px] bg-surface p-4 text-3xl font-semibold tracking-widest">{c.code}</li>)}</ul><p className="mt-4 text-sm text-muted">Only enter a code for a payment you&apos;re making right now. Never read it out to anyone.</p></>;
}
function WalletLink({ id }: { id: string }) {
  const { data, error } = useAsk<{ link: string | null }>(id, "wallet");
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { if (data?.link) QRCode.toDataURL(data.link, { width: 480, margin: 1 }).then(setQr, () => {}); }, [data]);
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (!data) return <p className="text-muted">Preparing your card…</p>;
  if (!data.link) return <p className="text-muted">This card is added by hand. In Apple Wallet or Google Wallet, choose to add a payment card and type in your card details.</p>;
  return (
    <>
      <div className="sm:hidden"><Button className="w-full" onClick={() => { window.location.href = data.link!; }}>Open wallet</Button></div>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated in the browser, never uploaded */}
      <div className="max-sm:hidden"><p className="mb-4 text-muted">Scan this with your phone. It&apos;s personal to you and only works for a short time.</p>{qr && <img src={qr} alt="QR code that adds your card to your phone" className="mx-auto size-60 rounded-lg" />}</div>
    </>
  );
}

function TestTools({ card }: { card: Card }) {
  const { refresh } = useOverview();
  const [merchant, setMerchant] = useState("Apple Store");
  const [text, setText] = useState("8.40");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (name: string, payload: object) => {
    setBusy(name);
    setError(null);
    try { await api(`/card/${card.id}`, { body: { ...payload, key: crypto.randomUUID() } }); await refresh(); } catch (e) { setError(explain(e)); }
    setBusy(null);
  };
  return (
    <section className="mt-10 rounded-card bg-amber-soft p-6">
      <h2 className="text-lg font-semibold">Test tools</h2>
      <p className="mt-1 text-[15px] text-amber">Only on the test network. These create simulated card events at Vibed so you can see round-ups work.</p>
      {error && <div className="mt-4"><Notice tone="bad">{error}</Notice></div>}
      {card.activation_pending ? <Button className="mt-5" busy={!!busy} onClick={() => act("on", { action: "simulate_activation" })}>Switch the card on now</Button> : (
        <div className="mt-5 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto_auto]">
          <Field label="Shop" value={merchant} onChange={(e) => setMerchant(e.target.value)} /><Field label="Amount" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
          <Button className="h-12" busy={busy === "yes"} onClick={() => act("yes", { action: "simulate_purchase", merchant, amount: text, outcome: "approved" })}>Buy</Button>
          <Button className="h-12" look="quiet" busy={busy === "no"} onClick={() => act("no", { action: "simulate_purchase", merchant, amount: text, outcome: "declined" })}>Decline</Button>
        </div>
      )}
    </section>
  );
}
