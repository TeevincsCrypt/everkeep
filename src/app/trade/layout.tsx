import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { TokenSearch } from "@/components/trade/search";
import { WalletButton, Wallets } from "@/components/trade/wallet";
import { Logo } from "@/components/ui";
import { isMainnet, otherSite } from "@/lib/chains";
import { type Brand, cleanAccent, inkOn, TERMINAL_KEY, TERMINAL_URL } from "@/lib/terminal";

export const viewport: Viewport = { themeColor: "#06130e", width: "device-width", initialScale: 1 };

/** The brand set in the Vibed panel, refreshed every five minutes. */
async function brand(): Promise<Brand> {
  const own: Brand = { name: "Everkeep", logo_url: null, accent_color: "#8fe6ca", fee_percent: null, show_powered_by: true };
  try {
    const res = await fetch(`${TERMINAL_URL}/config`, { headers: { "x-vibed-key": TERMINAL_KEY }, next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    return res.ok ? { ...own, ...(await res.json()) } : own;
  } catch {
    return own;
  }
}
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await brand();
  return { title: { absolute: `${name} trading` }, description: "Trade Solana tokens and tokenized stocks from your own wallet." };
}

export default async function TradeLayout({ children }: { children: React.ReactNode }) {
  // Trading uses real money, so the demo site hands over to the real one.
  if (!isMainnet && otherSite) redirect(`${otherSite}/trade`);
  const b = await brand(), accent = cleanAccent(b.accent_color);
  return (
    <div className="term flex min-h-dvh flex-col text-white" style={{ "--accent": accent, "--on-accent": inkOn(accent) } as CSSProperties}>
      <Wallets>
        <header className="sticky top-0 z-20 border-b border-edge bg-night">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
            <Link href="/trade" className="flex min-h-11 items-center">
              {b.logo_url?.startsWith("https://")
                // eslint-disable-next-line @next/next/no-img-element -- hosted by Vibed
                ? <span className="flex items-center gap-2.5 text-[17px] font-semibold"><img src={b.logo_url} alt="" className="size-7 rounded-lg object-cover" />{b.name}</span>
                : <Logo onDark name={b.name} />}
            </Link>
            <div className="order-last w-full sm:order-none sm:ml-auto sm:max-w-md sm:flex-1"><TokenSearch /></div>
            <div className="ml-auto sm:ml-0"><WalletButton /></div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 sm:px-6">{children}</main>
        <footer className="mx-auto flex w-full max-w-[1500px] flex-wrap justify-between gap-x-8 gap-y-3 px-4 py-8 text-sm text-fog sm:px-6">
          <p className="max-w-2xl">Trades use real money and can lose all their value. {b.fee_percent != null && `A ${b.fee_percent}% fee is taken from each trade. `}This isn&apos;t investment advice.</p>
          <p className="flex gap-6"><Link href="/" className="underline underline-offset-4 hover:text-white">About Everkeep</Link>{b.show_powered_by && <a href="https://vibed.cards" target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-white">Powered by Vibed</a>}</p>
        </footer>
      </Wallets>
    </div>
  );
}
