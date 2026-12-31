"use client";
import { useEffect, useState } from "react";
import { backupFor, type Source } from "@/lib/market-backup";
import { terminal, TerminalError } from "@/lib/terminal";

type State<T> = { path: string; data: T | null; error: string | null };
const anything = () => true;
/**
 * Loads a path and keeps it fresh while the tab is visible. Old data stays on screen if a refresh fails.
 * The API sometimes answers without any prices; `whole` spots that, so we ask again and keep the last good answer.
 */
export function useLive<T>(path: string, every: number, whole: (data: T) => boolean = anything) {
  const [s, set] = useState<State<T>>({ path, data: null, error: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let wait = every;
      if (!document.hidden) {
        try {
          let data = await terminal<T>(path, { signal: stop.signal });
          for (let i = 0; i < 3 && !whole(data); i++) {
            await new Promise((r) => setTimeout(r, 1500));
            data = await terminal<T>(path, { signal: stop.signal });
          }
          if (whole(data)) set({ path, data, error: null });
          else wait = 6000;
          if (!whole(data)) set((old) => ({ path, data: old.path === path && old.data ? old.data : data, error: "The market isn't sending prices right now." }));
        } catch (e) {
          if (stop.signal.aborted) return;
          // Vibed's feed is down or unreachable: use the stand-in, and keep trying Vibed first each time.
          const down = e instanceof TerminalError && (e.status === 0 || e.status >= 500);
          const other = down ? await Promise.resolve(backupFor(path, stop.signal)).catch(() => null) : null;
          if (stop.signal.aborted) return;
          if (other) {
            set({ path, data: other as T, error: null });
            timer = setTimeout(load, Math.max(every, 30_000));
            return;
          }
          set((old) => ({ path, data: old.path === path ? old.data : null, error: (e as Error).message }));
          // The API asks for a minute's pause when we've called too often.
          wait = e instanceof TerminalError && e.status === 429 ? 60_000 : Math.max(every, 20_000);
        }
      }
      if (!stop.signal.aborted) timer = setTimeout(load, wait);
    };
    void load();
    return () => { stop.abort(); clearTimeout(timer); };
  }, [path, every, round, whole]);
  const mine = s.path === path;
  return { data: mine ? s.data : null, error: mine ? s.error : null, retry: () => { set({ path, data: null, error: null }); setRound((r) => r + 1); } };
}

export const Credit = ({ source }: { source?: Source }) => source ? (
  <p className="px-5 py-3 text-sm text-fog">Data from <a href={source.url} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-white">{source.name}</a></p>
) : null;

export const Problem = ({ children, retry }: { children: React.ReactNode; retry?: () => void }) => (
  <div role="status" className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center text-[15px] text-fog">
    <p className="max-w-sm">{children}</p>
    {retry && <button type="button" onClick={retry} className="min-h-11 rounded-full px-5 font-semibold text-white ring-1 ring-edge ring-inset hover:bg-white/5">Try again</button>}
  </div>
);

export function TokenLogo({ src, symbol, size = "size-9" }: { src?: string | null; symbol: string; size?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = src?.startsWith("https://") && broken !== src;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-white/10 text-sm font-semibold text-fog ${size}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- token logos live on many outside hosts */}
      {ok ? <img src={src!} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(src!)} /> : symbol.slice(0, 1).toUpperCase()}
    </span>
  );
}
