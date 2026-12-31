"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowDownToLine, ArrowUpRight, CandlestickChart, ChartNoAxesColumn, CreditCard, House, List, PiggyBank, Settings } from "lucide-react";
import { isMainnet, otherSite } from "@/lib/chains";
import { Logo } from "./ui";

const links = [
  { href: "/app", label: "Home", icon: House, mobile: true },
  { href: "/app/add", label: "Add money", icon: ArrowDownToLine, mobile: false },
  { href: "/app/send", label: "Send money", icon: ArrowUpRight, mobile: false },
  { href: "/app/card", label: "Card", icon: CreditCard, mobile: true },
  { href: "/app/vault", label: "Change Vault", short: "Vault", icon: PiggyBank, mobile: true },
  { href: "/app/portfolio", label: "Investments", short: "Invest", icon: ChartNoAxesColumn, mobile: true },
  // Trading is real money only, so it isn't offered inside the demo.
  ...(isMainnet ? [{ href: "/trade", label: "Trade", icon: CandlestickChart, mobile: false }] : []),
  { href: "/app/activity", label: "Activity", icon: List, mobile: true },
  { href: "/app/settings", label: "Settings", icon: Settings, mobile: false },
];

export function Nav() {
  const path = usePathname();
  const active = (h: string) => (h === "/app" ? path === h : path.startsWith(h));
  return (
    <>
      <aside className="sticky top-3 m-3 mr-0 hidden h-[calc(100dvh-1.5rem)] w-60 shrink-0 flex-col rounded-panel bg-white px-4 py-7 md:flex">
        <Link href="/" className="mb-8 px-2"><Logo /></Link>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px] font-medium transition-colors ${active(l.href) ? "bg-pine text-white" : "text-muted hover:bg-surface hover:text-ink"}`}>
              <l.icon className="size-[18px]" aria-hidden />{l.label}
            </Link>
          ))}
        </nav>
        {!isMainnet && <p className="mt-auto rounded-field bg-amber-soft p-3 text-sm text-amber"><b className="font-semibold">Demo mode.</b> Everything here is test money with no real value.{otherSite && <> <a href={otherSite} className="font-semibold underline underline-offset-2">Use the real Everkeep</a></>}</p>}
      </aside>
      <header className="flex items-center justify-between px-4 pt-4 md:hidden">
        <Link href="/app"><Logo /></Link>
        <span className="flex items-center gap-1">
          {!isMainnet && <span className="rounded-full bg-amber-soft px-2.5 py-0.5 text-[13px] font-medium text-amber">Demo</span>}
          <Link href="/app/settings" aria-label="Settings" className="grid size-11 place-items-center text-muted"><Settings className="size-5" /></Link>
        </span>
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {links.filter((l) => l.mobile).map((l) => (
          <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${active(l.href) ? "text-leaf-dark" : "text-muted"}`}>
            <l.icon className="size-5" aria-hidden />{l.short ?? l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
