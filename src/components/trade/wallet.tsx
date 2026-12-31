"use client";
import { ConnectionProvider, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { type WalletName, WalletReadyState } from "@solana/wallet-adapter-base";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { shortAddress } from "@/components/ui";

const here = () => encodeURIComponent(window.location.href);
const from = () => encodeURIComponent(window.location.origin);
// All three announce themselves to the wallet adapter when installed. On a phone, the links open this page inside the wallet's own browser.
const known = [
  { name: "Phantom", install: "https://phantom.com/download", open: () => `https://phantom.app/ul/browse/${here()}?ref=${from()}` },
  { name: "Solflare", install: "https://solflare.com/download", open: () => `https://solflare.com/ul/v1/browse/${here()}?ref=${from()}` },
  { name: "Backpack", install: "https://backpack.app/download", open: () => `https://backpack.app/ul/v1/browse/${here()}?ref=${from()}` },
];
const Picker = createContext<() => void>(() => {});
export const useWalletPicker = () => useContext(Picker);
const none: never[] = [];

export function Wallets({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <ConnectionProvider endpoint="https://api.mainnet-beta.solana.com">
      <WalletProvider wallets={none} autoConnect localStorageKey="everkeep.trade.wallet"
        onError={(e) => setError(/reject|denied|cancel/i.test(e.message) ? "You declined the request in your wallet." : e.message || "Your wallet didn't respond. Try again.")}>
        <PickerDialog error={error} clear={() => setError(null)}>{children}</PickerDialog>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function PickerDialog({ children, error, clear }: { children: ReactNode; error: string | null; clear: () => void }) {
  const { wallets, wallet, select, connect, connected, connecting } = useWallet();
  const ref = useRef<HTMLDialogElement>(null);
  const [wanted, setWanted] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  // Installed wallets are known only in the browser, so the list is drawn on opening, not in the page we send.
  const [opened, setOpened] = useState(false);
  const open = () => { setOpened(true); clear(); setWanted(null); setMobile(/android|iphone|ipad|ipod/i.test(navigator.userAgent)); ref.current?.showModal(); };
  useEffect(() => { if (connected) ref.current?.close(); }, [connected]);
  const ready = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  const missing = known.filter((k) => !ready.some((w) => w.adapter.name === k.name));
  const pick = (name: WalletName) => {
    clear(); setWanted(name);
    // Selecting connects on its own; asking again after a refusal needs a push.
    if (wallet?.adapter.name === name) connect().catch(() => {}); else select(name);
  };
  const row = "flex min-h-14 w-full items-center gap-3 rounded-field bg-white/5 px-4 text-left font-medium hover:bg-white/10";
  return (
    <Picker.Provider value={open}>
      {children}
      <dialog ref={ref} aria-label="Connect a wallet" onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card bg-panel p-0 text-white ring-1 ring-edge">
        <div className="p-6">
          <div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-medium">Connect a wallet</h2>
            <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="-mr-2 grid size-11 place-items-center rounded-full text-fog hover:bg-white/5"><X className="size-5" /></button></div>
          <div className="space-y-2">
            {opened && ready.map((w) => (
              <button key={w.adapter.name} type="button" className={row} onClick={() => pick(w.adapter.name)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- data URI supplied by the wallet */}
                <img src={w.adapter.icon} alt="" className="size-7 rounded-lg" />{w.adapter.name}
                {connecting && wanted === w.adapter.name && <span className="ml-auto text-sm text-fog">Check your wallet</span>}
              </button>
            ))}
            {opened && missing.map((k) => (
              <a key={k.name} className={row} href={k.install} target={mobile ? undefined : "_blank"} rel="noreferrer" onClick={(e) => { if (mobile) { e.preventDefault(); window.location.href = k.open(); } }}>
                <span className="grid size-7 place-items-center rounded-lg bg-white/10 text-sm" aria-hidden>{k.name[0]}</span>{k.name}
                <span className="ml-auto text-sm text-fog">{mobile ? "Open app" : "Install"}</span>
              </a>
            ))}
          </div>
          {error && <p role="alert" className="mt-4 text-[15px] text-down">{error}</p>}
          <p className="mt-5 text-sm text-fog">Your wallet approves every trade. Everkeep never holds your money or sees your keys.</p>
        </div>
      </dialog>
    </Picker.Provider>
  );
}

export function WalletButton() {
  const { publicKey, disconnect } = useWallet(), open = useWalletPicker();
  if (!publicKey) return <button type="button" onClick={open} className="min-h-11 shrink-0 rounded-full bg-(--accent) px-5 text-[15px] font-semibold text-(--on-accent) hover:opacity-90"><span className="sm:hidden">Connect</span><span className="max-sm:hidden">Connect wallet</span></button>;
  return (
    <span className="flex shrink-0 items-center rounded-full bg-white/5 pl-4 text-[15px] ring-1 ring-edge ring-inset">
      <span className="tnum font-medium">{shortAddress(publicKey.toBase58())}</span>
      <button type="button" onClick={() => void disconnect()} aria-label="Disconnect wallet" className="grid size-11 place-items-center rounded-full text-fog hover:text-white"><X className="size-4" /></button>
    </span>
  );
}
