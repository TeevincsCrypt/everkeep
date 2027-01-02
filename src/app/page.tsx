import Link from "next/link";
import { ArrowRight, Check, Plus } from "lucide-react";
import { CardFace, Streams } from "@/components/art";
import { MoneyDemo } from "@/components/money-demo";
import { SiteStrip } from "@/components/demo";
import { ButtonLink, Logo } from "@/components/ui";
import { formatUsd, toDecimal } from "@/lib/money";
import { accessMode } from "@/server/access";
import networkConfig from "@/lib/networks.json";
import { sponsorship } from "@/server/env";

const sources = new Intl.ListFormat("en", { type: "conjunction" }).format(networkConfig.networks.map((n) => n.mainnet.name));
const faqs = [
  ["Who controls my money?", "USDC on Solana sits in a wallet only you hold the keys to. Once you top up your virtual card, that part becomes a prepaid balance held by the card provider, not by you. Everkeep shows the two separately."],
  ["Do I need SOL?", "Not to get started. We pay to deliver your USDC, and add a small, one-time amount of SOL for network fees to qualifying first transfers. You do need a little of the sending network's own coin, such as ETH."],
  ["Where can I bring USDC from?", `${sources}. It has to be USDC issued by Circle, not a bridged copy such as USDC.e.`],
  ["What does it cost?", "Circle may charge a small fee on fast transfers. The virtual card has an issuing price and a top-up fee set by the card provider. You see every fee before you confirm."],
  ["Where does my spare change come from?", "From the amount you set aside for investing in your own wallet. Your card is charged only the real price."],
  ["Are tokenized stocks the same as shares?", "No. They are tokens issued by third parties that track a stock's price. They may not include voting rights or dividends, aren't offered in every country, and can lose value. Everkeep never buys one without your approval."],
  ["What if I lose my device?", "Your 12 recovery words restore the wallet in Everkeep, or in other Solana wallets such as Phantom. We can't recover them for you."],
];
const holders = [
  ["In your wallet", "You hold it", "USDC you bring over, money set aside for investing and your spare change. Everkeep can't move any of it without your approval."],
  ["On your virtual card", "The card provider holds it", "A prepaid balance for everyday payments. You choose when to top up and how much, and can freeze the card at any time."],
  ["In your investments", "You hold the tokens", "Tokenized stocks arrive in your own Solana wallet. Availability depends on where you live."],
];
const mint = process.env.NEXT_PUBLIC_EVERKEEP_TOKEN_MINT;
const h2 = "text-[clamp(32px,5vw,56px)] leading-[1.05] font-medium";
const tile = "relative flex flex-col overflow-hidden rounded-card p-6 sm:p-8";

export default function Landing() {
  const sol = sponsorship();
  return (
    <main className="space-y-2 p-2 sm:space-y-3 sm:p-3">
      <SiteStrip open={accessMode() === "open"} />
      <section className="relative flex min-h-[min(860px,calc(100svh-4rem))] flex-col overflow-hidden rounded-panel bg-night text-white">
        <Streams animated className="max-sm:!h-[330px] max-sm:[mask-image:linear-gradient(to_bottom,#000_60%,transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_top,#04100b_6%,transparent_58%)]" aria-hidden />
        <header className="relative flex items-center justify-between gap-6 px-5 py-5 sm:px-9">
          <Logo onDark />
          <nav aria-label="Page" className="hidden gap-8 text-[15px] text-white/80 md:flex">{[["#how", "How it works"], ["#inside", "What's inside"], ["#who", "Who holds what"], ["#questions", "Questions"], ["/trade", "Trade"]].map(([href, label]) => <a key={href} href={href} className="py-2 transition-colors hover:text-white">{label}</a>)}</nav>
          <ButtonLink href="/start" look="light">Open app</ButtonLink>
        </header>
        <div className="relative mt-auto grid items-end gap-10 px-5 pt-52 pb-8 sm:px-9 sm:pb-11 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div>
            <h1 className="text-[clamp(34px,10.4vw,46px)] leading-[1.02] font-medium sm:text-[68px] xl:text-[84px]"><span className="line-moves block">Your money <i className="it">moves.</i></span> <span className="line-grows block">Your future <i className="it">grows.</i></span></h1>
            <p className="hero-rise mt-5 max-w-md text-lg leading-relaxed text-white/80">Bring USDC to Solana, spend with your virtual card and turn spare change into investments.</p>
            <div className="hero-rise mt-8 flex flex-wrap items-center gap-3 [animation-delay:.32s]"><ButtonLink look="light" href="/start">Start with USDC</ButtonLink><ButtonLink look="glass" href="#how">Explore Everkeep</ButtonLink></div>
          </div>
          <Receipt />
        </div>
      </section>

      <section className="rounded-panel bg-white px-5 py-20 sm:px-9 sm:py-32">
        <p className="ink-in mx-auto max-w-4xl text-center text-[clamp(27px,4.3vw,48px)] leading-[1.18] font-medium text-balance"><i className="it">Spending and investing</i> usually live apart. Everkeep joins them, so an ordinary purchase puts <i className="it">a little aside</i> for later.</p>
      </section>

      <section id="how" className="rounded-panel bg-[linear-gradient(180deg,#0b3d2a,#17704a_48%,#5cc592)] px-3 pt-16 pb-3 text-white sm:px-9 sm:pt-24 sm:pb-9">
        <div className="mx-auto max-w-6xl">
          <h2 className={`reveal mx-auto max-w-3xl px-2 text-center ${h2}`}>Follow a few hundred dollars <i className="it">through Everkeep</i></h2>
          <p className="mx-auto mt-5 mb-12 max-w-md px-2 text-center text-lg text-white/85">Move the sliders and tick a purchase. Each one is rounded up to the next dollar.</p>
          <MoneyDemo />
        </div>
      </section>

      <section id="inside" className="rounded-panel bg-night px-3 pt-16 pb-3 text-white sm:px-9 sm:pt-24 sm:pb-9">
        <div className="mx-auto max-w-6xl">
          <h2 className={`reveal max-w-2xl px-2 ${h2}`}>Everything you need to <i className="it">arrive on Solana</i></h2>
          <div className="mt-12 grid gap-3 lg:grid-cols-12">
            <div className={`${tile} bg-[linear-gradient(200deg,#dff5e8,#8ed9b2_70%,#4fb987)] text-ink lg:col-span-7 lg:row-span-2`}>
              <h3 className="text-[28px] leading-tight font-medium">A virtual card that <i className="it">starts the habit</i></h3>
              <p className="mt-3 max-w-md text-pine">Pay online, or with Apple Pay and Google Pay. Top it up, freeze it and see each purchase as it lands.</p>
              <div className="reveal mx-auto mt-10 w-full max-w-[420px] sm:mt-auto sm:pt-12"><CardFace lastFour="0000" /></div>
            </div>
            <div className={`${tile} bg-white/[.07] lg:col-span-5`}>
              <h3 className="text-lg text-white/75">Network fees to begin with, on us</h3>
              <p className="tnum mt-6 bg-[linear-gradient(100deg,#fff,#7fe3b0)] bg-clip-text text-[56px] leading-none font-medium text-transparent sm:text-[72px]">{toDecimal(sol.lamports, 9)} <i className="it">SOL</i></p>
              <p className="mt-5 text-white/75">Sent once, with a first transfer of {formatUsd(sol.minTransfer)} or more, while daily places last.</p>
            </div>
            <div className={`${tile} bg-white/[.07] lg:col-span-5`}>
              <div className="flex items-center gap-3 text-lg font-medium" aria-hidden><span className="rounded-full bg-white px-4 py-2 text-ink">6 networks</span><span className="crossing h-0.5 flex-1 rounded-full bg-[linear-gradient(90deg,#fff,#58e0a0)]" /><ArrowRight className="-ml-4 size-5 text-[#58e0a0]" /><span className="rounded-full bg-[#58e0a0] px-4 py-2 text-ink">Solana</span></div>
              <h3 className="mt-7 text-2xl font-medium">Real USDC, <i className="it">not a wrapped copy</i></h3>
              <p className="mt-2 text-white/75">Bring it from {sources}. Circle&apos;s own transfer system moves it.</p>
            </div>
            <div className={`${tile} justify-between gap-8 bg-white/[.07] sm:flex-row sm:items-center lg:col-span-12`}>
              <div className="max-w-md"><h3 className="text-[28px] leading-tight font-medium">Nothing is bought <i className="it">until you say so</i></h3><p className="mt-3 text-white/75">See the price and the fee, then sign with your own wallet. Suggestions stay suggestions.</p></div>
              <span className="inline-flex items-center gap-3 self-start rounded-full bg-white/10 py-2 pr-5 pl-2 text-white sm:self-center"><span className="grid size-9 place-items-center rounded-full bg-[#58e0a0] text-ink"><Check className="size-5" aria-hidden /></span>Approved by you</span>
            </div>
          </div>
        </div>
      </section>

      <section id="who" className="rounded-panel bg-white px-3 pt-16 pb-3 sm:px-9 sm:pt-24 sm:pb-9">
        <div className="mx-auto max-w-6xl">
          <h2 className={`reveal mx-auto max-w-2xl px-2 text-center ${h2}`}>You always know <i className="it">who holds what</i></h2>
          <div className="mt-12 grid gap-3 md:grid-cols-3">
            {holders.map(([a, b, c], i) => (
              <div key={a} className={`${tile} min-h-72 justify-between gap-10 bg-[linear-gradient(180deg,#f1f8f4,#c9ecd8)]`}><p className="font-medium text-leaf-dark">{a}</p><div className="reveal" style={{ "--i": i } as React.CSSProperties}><h3 className="text-[27px] leading-tight font-medium">{b}</h3><p className="mt-3 leading-relaxed text-pine/85">{c}</p></div></div>
            ))}
          </div>
        </div>
      </section>

      <section id="questions" className="rounded-panel bg-[linear-gradient(180deg,#e4f4ea,#a5dfc0)] px-3 py-16 sm:px-9 sm:py-24">
        <h2 className={`reveal text-center ${h2}`}>Questions <i className="it">worth asking</i></h2>
        <div className="mx-auto mt-12 max-w-3xl space-y-2.5">
          {faqs.map(([q, a]) => <details key={q} className="faq group rounded-card bg-white px-5 sm:px-7"><summary className="flex min-h-16 list-none items-center justify-between gap-4 text-[17px] font-medium">{q}<Plus className="size-5 shrink-0 text-leaf transition-transform duration-300 group-open:rotate-45" aria-hidden /></summary><p className="max-w-2xl pb-6 leading-relaxed text-muted">{a}</p></details>)}
        </div>
      </section>

      <section className="overflow-hidden rounded-panel bg-[radial-gradient(90%_70%_at_50%_0,#1d8a5a,#0b3d2a_45%,#06130e_80%)] text-white">
        <div className="px-5 pt-20 pb-24 text-center sm:pt-28 sm:pb-32">
          <h2 className={`reveal mx-auto max-w-3xl ${h2}`}>Bring your money to Solana. <i className="it"><span className="whitespace-nowrap">Spend it.</span> <span className="whitespace-nowrap">Invest the change.</span></i></h2>
          <ButtonLink look="light" href="/start" className="mt-9">Get started</ButtonLink>
        </div>
        <footer className="mx-5 grid gap-8 border-t border-white/15 py-9 text-sm leading-relaxed text-white/70 sm:mx-9 md:grid-cols-[auto_minmax(0,1fr)] md:gap-20">
          <div><Logo onDark /><p className="mt-4"><Link className="inline-block py-2 text-white underline underline-offset-4" href="/start">Open app</Link></p></div>
          <div className="max-w-2xl md:ml-auto"><p>Everkeep is not a bank or a broker and doesn&apos;t give investment advice. Balances are not insured. Tokenized stocks carry risk, have eligibility restrictions and may not give you the rights of ordinary shares.</p>{mint && <p className="mt-3 break-all">EVERKEEP token on Solana: {mint}</p>}</div>
        </footer>
      </section>
    </main>
  );
}

/** A purchase being split: the card pays the price, the vault keeps the change. */
function Receipt() {
  return (
    <figure className="hero-receipt w-full max-w-[400px] rounded-card bg-[#0d2a1f]/70 p-6 ring-1 ring-white/20 ring-inset backdrop-blur-xl lg:mb-1">
      <figcaption className="text-sm text-white/70">Example purchase, rounded up to $9.00</figcaption>
      <div className="mt-4 flex items-baseline justify-between"><span className="text-lg">Corner cafe</span><span className="tnum text-[34px] leading-none font-medium">$8.40</span></div>
      <div className="mt-5 flex h-11 gap-1 text-sm font-medium"><span className="flex flex-[84] items-center rounded-lg bg-white/15 px-3.5">Card pays $8.40</span><span className="hero-change flex-[16] rounded-lg bg-[#f0c75e]" /></div>
      <div className="mt-4 flex justify-between"><span className="text-white/70">You keep</span><span className="hero-keep tnum font-medium text-[#ffdf94]">$0.60 to invest</span></div>
    </figure>
  );
}
