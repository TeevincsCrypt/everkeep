"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useOverview } from "@/components/overview";
import { Button, Dialog, Field, Notice, Page, Row, Section } from "@/components/ui";
import { api, explain } from "@/lib/api";
import { keypairFromWords, normalizeWords, saveWallet, storedWalletAddress, unlockWords, validWords } from "@/lib/browser-wallet";
import { toDecimal } from "@/lib/money";

export default function Settings() {
  const { data } = useOverview();
  const router = useRouter();
  const [here, setHere] = useState<boolean | null>(null);
  const [open, setOpen] = useState<"reveal" | "restore" | null>(null);
  useEffect(() => { const t = setTimeout(() => setHere(storedWalletAddress() === data.solanaAddress), 0); return () => clearTimeout(t); }, [data.solanaAddress, open]);
  const everkeep = data.solanaWalletType === "everkeep";
  return (
    <Page title={<i className="it">Settings</i>}>
      <Section title="Your Solana wallet" className="mt-0">
        <dl className="rounded-card bg-white px-5 py-2 sm:px-7"><Row label="Address"><span className="break-all">{data.solanaAddress}</span></Row><Row label="Type">{everkeep ? "Everkeep wallet, keys held by you" : "Your existing wallet"}</Row><Row label="Network fee balance">{data.wallet ? `${toDecimal(BigInt(data.wallet.lamports), 9)} SOL` : "Unavailable"}</Row></dl>
        {everkeep && <div className="mt-5 space-y-4">
          <p className="max-w-xl text-muted">Your 12 recovery words open this same wallet in Phantom, Solflare and other Solana wallets, with or without Everkeep.</p>
          {here === false && <Notice tone="wait">This browser doesn&apos;t have your wallet&apos;s keys, so you can look but not approve anything. Restore it with your recovery words.</Notice>}
          {here === false ? <Button onClick={() => setOpen("restore")}>Restore wallet here</Button> : <Button look="quiet" onClick={() => setOpen("reveal")}>Show recovery words</Button>}
        </div>}
      </Section>
      <Section title="Connected Base wallet"><dl className="rounded-card bg-white px-5 py-2 sm:px-7"><Row label="Address"><span className="break-all">{data.baseAddress}</span></Row></dl></Section>
      <Section title="Session"><Button look="quiet" onClick={async () => { await api("/auth/logout", { method: "POST" }); router.replace("/"); }}>Sign out</Button><p className="mt-3 max-w-xl text-sm text-muted">Signing out keeps your encrypted wallet in this browser. Make sure you have your recovery words before clearing browser data.</p></Section>
      <Dialog open={open === "reveal"} onClose={() => setOpen(null)} title="Recovery words"><Reveal /></Dialog>
      <Dialog open={open === "restore"} onClose={() => setOpen(null)} title="Restore your wallet"><Restore address={data.solanaAddress!} onDone={() => setOpen(null)} /></Dialog>
    </Page>
  );
}

function Reveal() {
  const [pw, setPw] = useState("");
  const [words, setWords] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (words) return <><ol className="grid grid-cols-2 gap-x-4 rounded-field bg-surface p-4">{words.split(" ").map((w, i) => <li key={i} className="flex gap-3 py-1.5"><span className="tnum w-6 text-right text-muted">{i + 1}</span><b className="font-semibold">{w}</b></li>)}</ol><p className="mt-4 text-[15px] text-muted">Anyone with these words can take your money. Everkeep will never ask for them.</p></>;
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { setWords(await unlockWords(pw)); } catch (x) { setError(explain(x)); } }}><Field label="Wallet password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="Make sure nobody can see your screen." />{error && <Notice tone="bad">{error}</Notice>}<Button type="submit" className="w-full">Show words</Button></form>;
}

function Restore({ address, onDone }: { address: string; onDone: () => void }) {
  const [words, setWords] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!validWords(words)) return setError("Those aren't valid recovery words. Check the spelling and order.");
      if (keypairFromWords(normalizeWords(words)).publicKey.toBase58() !== address) return setError("Those words belong to a different wallet.");
      if (pw.length < 10) return setError("Use a password of at least 10 characters.");
      await saveWallet(words, pw);
      onDone();
    }}>
      <textarea aria-label="Recovery words" placeholder="Your 12 words" rows={3} autoCapitalize="none" autoComplete="off" spellCheck={false} value={words} onChange={(e) => setWords(e.target.value)} className="w-full rounded-field bg-white p-4 ring-1 ring-inset ring-line" />
      <Field label="New password for this browser" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" className="w-full">Restore</Button>
    </form>
  );
}
