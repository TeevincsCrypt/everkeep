"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Streams } from "@/components/art";
import { Button, Field, Logo, Notice } from "@/components/ui";
import { api, ApiError, explain } from "@/lib/api";
import { type InjectedSolana, injectedSolanaWallets, newRecoveryWords, normalizeWords, saveWallet, signWithWords, validWords } from "@/lib/browser-wallet";
import { discoverWallets, type EvmWallet, requestAccount, signMessage } from "@/lib/evm";
import type { Overview } from "@/lib/types";

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
async function linkSolana(address: string, walletType: "everkeep" | "external", sign: (m: string) => Promise<Uint8Array>) {
  const { nonce, message } = await api<{ nonce: string; message: string }>("/auth/nonce", { body: { purpose: "link_solana", address } });
  await api("/wallets/solana", { body: { address, nonce, walletType, signature: hex(await sign(message)) } });
}

export default function Start() {
  const router = useRouter();
  const [step, setStep] = useState<"loading" | "connect" | "solana">("loading");
  const check = useCallback(async () => {
    try {
      const me = await api<Overview>("/me");
      if (me.solanaAddress) router.replace("/app");
      else setStep("solana");
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) console.error(e);
      setStep("connect");
    }
  }, [router]);
  useEffect(() => { const t = setTimeout(check, 0); return () => clearTimeout(t); }, [check]);
  const steps = ["Connect your wallet", "Set up Solana", "Move USDC"];
  const at = step === "solana" ? 1 : 0;
  return (
    <div className="grid min-h-dvh gap-3 p-2 sm:p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <aside className="relative hidden overflow-hidden rounded-panel bg-night text-white lg:block"><Streams animated /><div className="absolute inset-0 bg-[linear-gradient(to_top,#04100b,transparent_60%)]" /><p className="absolute inset-x-9 bottom-10 text-[clamp(40px,4.4vw,64px)] leading-[1.03] font-medium tracking-[-.035em]"><span className="block">Your keys.</span><span className="block">Your money.</span> <i className="it">Your call.</i></p></aside>
    <div className="rounded-panel bg-white px-5 py-6 sm:py-9"><div className="mx-auto max-w-lg">
      <Link href="/"><Logo /></Link>
      <ol className="mt-10 flex gap-2" aria-label="Setup progress">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className="flex-1">
            <div className={`h-1.5 rounded-full ${i <= at ? "bg-leaf" : "bg-line"}`} />
            <p className={`mt-2 text-sm ${i === at ? "font-semibold" : "text-muted"}`}>{s}</p>
          </li>
        ))}
      </ol>
      <main className="mt-10">
        {step === "loading" && <div className="h-64 animate-pulse rounded-card bg-surface" aria-label="Loading" />}
        {step === "connect" && <Connect onDone={check} />}
        {step === "solana" && <SolanaSetup onDone={() => router.replace("/app/add")} />}
      </main>
    </div></div></div>
  );
}

function Connect({ onDone }: { onDone: () => Promise<void> }) {
  const [wallets, setWallets] = useState<EvmWallet[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => discoverWallets(setWallets), []);
  async function connect(w: EvmWallet) {
    setBusy(w.rdns);
    setError(null);
    try {
      const address = await requestAccount(w.provider);
      const { nonce, message } = await api<{ nonce: string; message: string }>("/auth/nonce", { body: { purpose: "signin", address } });
      const signature = await signMessage(w.provider, address, message);
      await api("/auth/verify", { body: { address, nonce, signature } });
      localStorage.setItem("everkeep.evm", w.rdns);
      await onDone();
    } catch (e) {
      setError(explain(e));
    }
    setBusy(null);
  }
  return (
    <>
      <h1 className="text-[36px] leading-[1.08] font-medium">Connect the wallet that holds your USDC</h1>
      <p className="mt-3 text-muted">You&apos;ll sign a free message to prove it&apos;s yours. It can&apos;t move money.</p>
      <div className="mt-7 space-y-3">
        {wallets?.map((w) => (
          <button key={w.rdns} type="button" disabled={!!busy} onClick={() => connect(w)} className="flex min-h-16 w-full items-center gap-4 rounded-card bg-surface px-5 text-left text-[17px] font-semibold transition-colors hover:bg-mint disabled:opacity-60">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URI supplied by the wallet */}
            {w.icon?.startsWith("data:image/") ? <img src={w.icon} alt="" className="size-8 rounded-lg" /> : <span className="size-8 rounded-lg bg-pine" />}
            {w.name}
            {busy === w.rdns && <span className="ml-auto text-sm font-medium text-muted">Check your wallet</span>}
          </button>
        ))}
        {wallets?.length === 0 && (
          <div className="rounded-card bg-surface p-6">
            <p className="font-semibold">We didn&apos;t find a wallet in this browser</p>
            <p className="mt-1 text-muted">On a phone, open Everkeep inside the MetaMask app. On a computer, install MetaMask and reload this page.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button onClick={() => { window.location.href = `https://metamask.app.link/dapp/${window.location.host}/start`; }}>Open in MetaMask</Button>
              <Button look="quiet" onClick={() => window.open("https://metamask.io/download", "_blank", "noopener")}>Get MetaMask</Button>
            </div>
          </div>
        )}
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </>
  );
}

type Mode = "choose" | "words" | "confirm" | "restore" | "password";
function SolanaSetup({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("choose");
  const [words, setWords] = useState("");
  const [asked, setAsked] = useState<number[]>([]);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [injected, setInjected] = useState<{ name: string; provider: InjectedSolana }[]>([]);
  useEffect(() => { const t = setTimeout(() => setInjected(injectedSolanaWallets()), 300); return () => clearTimeout(t); }, []);
  const go = (m: Mode) => { setError(null); setMode(m); };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(explain(e)); }
    setBusy(false);
  };
  const connect = (p: InjectedSolana) => run(async () => {
    await p.connect();
    const address = p.publicKey?.toString();
    if (!address) throw new Error("That wallet didn't share an address.");
    await linkSolana(address, "external", async (m) => {
      const r = await p.signMessage(new TextEncoder().encode(m), "utf8");
      return "signature" in r ? r.signature : r;
    });
    onDone();
  });
  const finish = () => run(async () => {
    const address = await saveWallet(words, pw);
    await linkSolana(address, "everkeep", async (m) => signWithWords(words, m));
    onDone();
  });
  const list = words.split(" ");
  const errorBox = error && <Notice tone="bad">{error}</Notice>;

  if (mode === "choose") return (
    <>
      <h1 className="text-[36px] leading-[1.08] font-medium">Your own wallet on Solana</h1>
      <p className="mt-3 text-muted">This is where your USDC will arrive. Only you hold the keys, so Everkeep can never move or freeze what&apos;s in it.</p>
      <div className="mt-7 space-y-3">
        <Button className="w-full" onClick={() => {
          setWords(newRecoveryWords());
          const pick = new Set<number>();
          while (pick.size < 3) pick.add(crypto.getRandomValues(new Uint32Array(1))[0] % 12);
          setAsked([...pick].sort((a, b) => a - b));
          setAnswers(["", "", ""]);
          go("words");
        }}>Create a new wallet</Button>
        {injected.map((w) => <Button key={w.name} look="soft" className="w-full" busy={busy} onClick={() => connect(w.provider)}>Use my {w.name} wallet</Button>)}
        <Button look="quiet" className="w-full" onClick={() => { setWords(""); go("restore"); }}>Restore with recovery words</Button>
        {errorBox}
      </div>
    </>
  );
  if (mode === "words") return (
    <>
      <h1 className="text-[36px] leading-[1.08] font-medium">Write down these 12 words</h1>
      <p className="mt-3 text-muted">They are the only way back into your wallet if you lose this device or forget your password. We never see them and can&apos;t recover them.</p>
      <ol className="mt-6 grid grid-cols-2 gap-x-6 rounded-card bg-surface p-5 sm:grid-cols-3">
        {list.map((w, i) => <li key={i} className="flex gap-3 py-2 text-[17px]"><span className="tnum w-6 text-right text-muted">{i + 1}</span><span className="font-semibold">{w}</span></li>)}
      </ol>
      <button type="button" className="mt-3 inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-leaf-dark" onClick={async () => { await navigator.clipboard.writeText(words); setCopied(true); }}>
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied. Clear your clipboard after saving them." : "Copy words"}
      </button>
      <div className="mt-5 space-y-4">
        <Notice tone="wait">Anyone with these words can take your money. Keep them offline and never share them, even with someone claiming to be from Everkeep.</Notice>
        <Button className="w-full" onClick={() => go("confirm")}>I&apos;ve saved them</Button>
      </div>
    </>
  );
  if (mode === "confirm") return (
    <form onSubmit={(e) => { e.preventDefault(); if (asked.every((n, i) => answers[i].trim().toLowerCase() === list[n])) go("password"); else setError("Those words don't match. Check what you wrote down."); }}>
      <h1 className="text-[36px] leading-[1.08] font-medium">Check your backup</h1>
      <p className="mt-3 text-muted">Enter these three words from your list.</p>
      <div className="mt-6 space-y-4">
        {asked.map((n, i) => <Field key={n} label={`Word ${n + 1}`} autoComplete="off" autoCapitalize="none" spellCheck={false} value={answers[i]} onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))} />)}
        {errorBox}
        <Button type="submit" className="w-full">Continue</Button>
        <Button look="quiet" className="w-full" onClick={() => go("words")}>Show the words again</Button>
      </div>
    </form>
  );
  if (mode === "restore") return (
    <form onSubmit={(e) => { e.preventDefault(); if (!validWords(words)) return setError("Those aren't valid recovery words. Check the spelling and order."); setWords(normalizeWords(words)); go("password"); }}>
      <h1 className="text-[36px] leading-[1.08] font-medium">Restore your wallet</h1>
      <p className="mt-3 text-muted">Enter your 12 recovery words, separated by spaces. They stay in this browser.</p>
      <div className="mt-6 space-y-4">
        <textarea aria-label="Recovery words" rows={4} autoCapitalize="none" autoComplete="off" spellCheck={false} value={words} onChange={(e) => setWords(e.target.value)} className="w-full rounded-field bg-white p-4 text-base ring-1 ring-inset ring-line" />
        {errorBox}
        <Button type="submit" className="w-full">Continue</Button>
        <Button look="quiet" className="w-full" onClick={() => go("choose")}>Back</Button>
      </div>
    </form>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (pw.length < 10) return setError("Use at least 10 characters."); if (pw !== pw2) return setError("The passwords don't match."); void finish(); }}>
      <h1 className="text-[36px] leading-[1.08] font-medium">Set a wallet password</h1>
      <p className="mt-3 text-muted">It locks your wallet in this browser. You&apos;ll use it to approve payments and investments.</p>
      <div className="mt-6 space-y-4">
        <Field label="Password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 10 characters" />
        <Field label="Repeat password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {errorBox}
        <Button type="submit" className="w-full" busy={busy}>Finish setup</Button>
      </div>
    </form>
  );
}
