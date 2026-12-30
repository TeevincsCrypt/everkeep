import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { MoneyDemo } from "@/components/money-demo";
import { ButtonLink, Logo } from "@/components/ui";

const faqs = [
  ["Who controls my money?", "USDC on Solana sits in a wallet only you hold the keys to. Once you top up your virtual card, that part becomes a prepaid balance held by the card provider, not by you. Everkeep shows the two separately."],
  ["Do I need SOL?", "Not to get started. We pay to deliver your USDC, and add a small, one-time amount of SOL for network fees to qualifying first transfers. You do need a little ETH on Base to send."],
  ["What does it cost?", "Circle may charge a small fee on fast transfers. The virtual card has an issuing price and a top-up fee set by the card provider. You see every fee before you confirm."],
  ["Where does my spare change come from?", "From the amount you set aside for investing in your own wallet. Your card is charged only the real price."],
  ["Are tokenized stocks the same as shares?", "No. They are tokens issued by third parties that track a stock's price. They may not include voting rights or dividends, aren't offered in every country, and can lose value. Everkeep never buys one without your approval."],
  ["What if I lose my device?", "Your 12 recovery words restore the wallet in Everkeep, or in other Solana wallets such as Phantom. We can't recover them for you."],
];
const mint = process.env.NEXT_PUBLIC_EVERKEEP_TOKEN_MINT;

export default function Landing() {
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-8"><Logo /><ButtonLink href="/start" look="quiet">Open app</ButtonLink></header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-8 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:pt-14 lg:pb-28">
          <div>
            <h1 className="text-[clamp(28px,9.7vw,44px)] leading-[1.04] font-semibold sm:text-[60px] lg:text-[50px] xl:text-[56px]"><span className="line-moves block">Your money moves.</span> <span className="line-grows block">Your future grows.</span></h1>
            <p className="hero-rise mt-6 max-w-md text-lg leading-relaxed text-muted">Bring USDC to Solana, spend with your virtual card and turn spare change into investments.</p>
            <div className="hero-rise mt-9 flex flex-wrap gap-3 [animation-delay:.32s]"><ButtonLink href="/start">Start with USDC</ButtonLink><ButtonLink look="quiet" href="#how">Explore Everkeep</ButtonLink></div>
          </div>
          <Hero />
        </section>
        <section id="how" className="border-y border-line bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
            <h2 className="reveal max-w-2xl text-[32px] leading-tight font-semibold sm:text-[42px]">Follow a few hundred dollars through Everkeep</h2>
            <p className="mt-4 mb-12 max-w-xl text-lg text-muted">Move the sliders and tick a purchase. Each one is rounded up to the next dollar.</p>
            <MoneyDemo />
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
          <h2 className="reveal max-w-2xl text-[32px] leading-tight font-semibold sm:text-[42px]">You always know who holds what</h2>
          <div className="mt-10 grid gap-px overflow-hidden rounded-card bg-line md:grid-cols-3">
            {[["In your wallet", "You hold it", "USDC you bring over, your investing reserve and your spare change. Everkeep can't move any of it without your approval."],
              ["On your virtual card", "The card provider holds it", "A prepaid balance for everyday payments. You choose when to top up and how much, and can freeze the card at any time."],
              ["In your investments", "You hold the tokens", "Tokenized stocks arrive in your own Solana wallet. Availability depends on where you live."]].map(([a, b, c], i) => (
              <div key={a} className="bg-surface p-7"><div className="reveal" style={{ "--i": i } as React.CSSProperties}><p className="text-muted">{a}</p><h3 className="mt-1 text-2xl font-semibold">{b}</h3><p className="mt-4 leading-relaxed text-muted">{c}</p></div></div>
            ))}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-8 sm:pb-28">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <h2 className="text-[32px] leading-tight font-semibold">Questions worth asking</h2>
            <div className="border-t border-line">
              {faqs.map(([q, a]) => <details key={q} className="faq group border-b border-line"><summary className="flex min-h-15 list-none items-center justify-between gap-4 text-lg font-medium">{q}<ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden /></summary><p className="max-w-2xl pb-6 leading-relaxed text-muted">{a}</p></details>)}
            </div>
          </div>
        </section>
        <section className="overflow-hidden bg-pine text-paper"><div className="closing-bar flex h-2 gap-[3px]" aria-hidden><span className="flex-[84] bg-leaf" /><span className="flex-[16] bg-[#e9c46a]" /></div><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 px-4 py-14 sm:px-8 sm:py-20"><h2 className="max-w-xl text-[32px] leading-tight font-semibold sm:text-[42px]">Bring your money to Solana. Spend it. Invest the change.</h2><ButtonLink look="soft" href="/start">Get started</ButtonLink></div></section>
      </main>
      <footer className="mx-auto max-w-6xl px-4 py-10 text-sm leading-relaxed text-muted sm:px-8">
        <Logo />
        <p className="mt-5 max-w-3xl">Everkeep is not a bank or a broker and doesn&apos;t give investment advice. Balances are not insured. Tokenized stocks carry risk, have eligibility restrictions and may not give you the rights of ordinary shares.</p>
        {mint && <p className="mt-3 break-all">EVERKEEP token on Solana: {mint}</p>}
        <p className="mt-3"><Link className="underline underline-offset-2" href="/start">Open app</Link></p>
      </footer>
    </>
  );
}

/** A purchase being split: the card pays the price, the vault keeps the change. */
function Hero() {
  return (
    <figure className="relative mx-auto w-full max-w-[520px] rounded-[20px] bg-mint px-5 pt-8 pb-7 sm:px-9 sm:pt-10">
      <div className="hero-card relative flex aspect-[1.586] w-[86%] flex-col justify-between overflow-hidden rounded-[18px] bg-pine p-5 text-paper sm:p-7">
        <svg viewBox="0 0 400 252" className="absolute inset-0 size-full" aria-hidden><path className="wave" d="M400 40C300 60 270 150 160 170S20 200 0 252h400z" fill="#1b4a3a" /><path className="wave wave-front" d="M400 120c-70 10-110 70-190 84S70 230 50 252h350z" fill="#256349" /></svg>
        <span className="relative flex items-baseline justify-between"><span className="text-lg font-semibold">Everkeep</span><span className="text-sm text-mint">Virtual card</span></span>
        <span className="tnum relative mb-10 tracking-[0.12em]">•••• 0000</span>
      </div>
      <div className="hero-receipt relative -mt-9 ml-auto w-[80%] rounded-card bg-white p-5">
        <div className="flex justify-between"><span className="font-medium">Corner cafe</span><span className="tnum font-semibold">$8.40</span></div>
        <div className="mt-4 flex h-9 gap-[3px] overflow-hidden rounded-md text-[13px] font-semibold"><span className="flex flex-[84] items-center bg-surface px-3">Card pays $8.40</span><span className="hero-change flex-[16] bg-[#e9c46a]" /></div>
        <div className="mt-3 flex justify-between text-[15px]"><span className="text-muted">You keep</span><span className="hero-keep tnum font-semibold text-leaf-dark">$0.60 to invest</span></div>
      </div>
      <figcaption className="mt-5 text-sm text-leaf-dark">Example purchase, rounded up to $9.00</figcaption>
    </figure>
  );
}
