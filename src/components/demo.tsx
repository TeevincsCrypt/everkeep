import { isMainnet, otherSite } from "@/lib/chains";
import { Notice } from "./ui";

const link = "font-semibold underline underline-offset-2";

/** Shown to signed-in people while real money is limited to a small group. */
export const NotOpen = () => (
  <Notice tone="wait">Everkeep is opening to a small group first, and this wallet isn&apos;t on the list yet. You can look around, but not move money.{otherSite && <> <a href={otherSite} className={link}>Try it with test money</a></>}</Notice>
);

/** One line above the landing page saying which Everkeep this is. */
export function SiteStrip({ open }: { open: boolean }) {
  if (isMainnet && open && !otherSite) return null;
  return (
    <p className="px-4 py-1.5 text-center text-[15px] text-pine">
      {isMainnet ? (open ? "Want to look around first?" : "Everkeep is opening to a small group first.") : <><b className="font-semibold">Demo mode.</b> Everything here uses test money.</>}
      {otherSite && <> <a href={otherSite} className={`whitespace-nowrap ${link}`}>{isMainnet ? "Try the demo" : "Go to the real Everkeep"}</a></>}
    </p>
  );
}
