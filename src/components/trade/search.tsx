"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { changeColor, percent, price, terminal, type Token } from "@/lib/terminal";
import { shortAddress } from "@/components/ui";
import { TokenLogo } from "./data";

const isAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export function TokenSearch() {
  const [text, setText] = useState(""), [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; tokens: Token[]; error?: string } | null>(null);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), router = useRouter();
  const q = text.trim(), valid = q.length >= 2 && q.length <= 64;
  useEffect(() => {
    if (!valid) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      const ask = () => terminal<{ tokens: Token[] }>(`/search?q=${encodeURIComponent(q)}`, { signal: stop.signal, timeout: 8000 });
      // One quiet retry when the market drops a request.
      ask().catch(async (e) => {
        if (stop.signal.aborted || (e.status > 0 && e.status < 500)) throw e;
        await new Promise((r) => setTimeout(r, 1200));
        return ask();
      })
        .then((r) => setFound({ q, tokens: r.tokens }), (e) => { if (!stop.signal.aborted) setFound({ q, tokens: [], error: e.message }); });
    }, 300);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q, valid]);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);
  const done = () => { setOpen(false); setText(""); input.current?.blur(); };
  const hits = found?.q === q ? found : null;
  return (
    <div ref={box} className="relative w-full" onKeyDown={(e) => { if (e.key === "Escape") { setOpen(false); input.current?.focus(); } }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); const mint = hits?.tokens[0]?.mint ?? (isAddress(q) ? q : null); if (mint) { router.push(`/trade/${mint}`); done(); } }}>
        <Search className="pointer-events-none absolute top-3 left-4 size-5 text-fog" aria-hidden />
        <input ref={input} type="search" value={text} maxLength={64} onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }}
          aria-label="Search tokens" placeholder="Name, symbol or address" autoComplete="off" spellCheck={false}
          className="h-11 w-full rounded-full bg-white/5 pr-4 pl-12 text-base ring-1 ring-edge ring-inset placeholder:text-fog" />
      </form>
      {open && q && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(28rem,60vh)] overflow-y-auto rounded-field bg-panel p-1.5 shadow-2xl ring-1 ring-edge">
          {!valid ? <p className="p-3 text-[15px] text-fog">Type at least 2 characters.</p>
            : !hits ? <p role="status" className="p-3 text-[15px] text-fog">Searching…</p>
            : hits.error ? <div className="p-3 text-[15px]"><p role="alert" className="text-down">{hits.error}</p>
              {isAddress(q) && <Link href={`/trade/${q}`} onClick={done} className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Open this address anyway</Link>}</div>
            : !hits.tokens.length ? <p role="status" className="p-3 text-[15px] text-fog">No tokens match “{q}”.</p>
            : <ul>{hits.tokens.map((t) => (
              <li key={t.mint}><Link href={`/trade/${t.mint}`} onClick={done} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-white/5">
                <TokenLogo src={t.logo} symbol={t.symbol} />
                <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{t.symbol}</b><span className="block truncate text-sm text-fog">{t.name} · {shortAddress(t.mint)}</span></span>
                <span className="tnum text-right"><span className="block">{price(t.price)}</span><span className={`block text-sm ${changeColor(t.change24h)}`}>{percent(t.change24h)}</span></span>
              </Link></li>
            ))}</ul>}
        </div>
      )}
    </div>
  );
}
