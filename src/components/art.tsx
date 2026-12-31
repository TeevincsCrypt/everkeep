import { useId } from "react";

const LINES = Array.from({ length: 30 }, (_, i) => {
  const t = i / 29, spread = Math.round((t - 0.45) * 1050 * (0.55 + Math.abs(t - 0.45)));
  return { spread, width: [1, 2.5, 1.2, 6, 1.5, 3.5][i % 6], opacity: [0.5, 0.85, 0.4, 0.55, 0.7, 0.9][(i * 5) % 6], delay: ((i * 7) % 10) / 14 };
});

/** Streams of money heading one way, with a single gold strand of spare change peeling off. */
export function Streams({ animated = false, className = "" }: { animated?: boolean; className?: string }) {
  const id = useId();
  const path = (spread: number) => `M-60 330C420 330 700 ${330 + Math.round(spread * 0.12)} 1460 ${330 + spread}`;
  return (
    <svg viewBox="0 0 1400 800" preserveAspectRatio="xMidYMid slice" className={`${animated ? "streams" : ""} pointer-events-none absolute inset-0 size-full ${className}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1="0" x2="1400" y1="0" y2="0"><stop stopColor="#2fd488" stopOpacity="0" /><stop offset=".3" stopColor="#e9fff3" /><stop offset=".5" stopColor="#58e0a0" /><stop offset=".8" stopColor="#17905a" /><stop offset="1" stopColor="#0d5a39" stopOpacity=".35" /></linearGradient>
        <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="0" x2="1400" y1="0" y2="0"><stop offset=".25" stopColor="#ffe9b0" stopOpacity="0" /><stop offset=".55" stopColor="#ffdf94" /><stop offset="1" stopColor="#e9b949" /></linearGradient>
        <radialGradient id={`${id}c`} gradientUnits="userSpaceOnUse" cx="430" cy="330" r="430" gradientTransform="matrix(1 0 0 .34 0 218)"><stop stopColor="#7dfabb" stopOpacity=".6" /><stop offset=".45" stopColor="#1fae6d" stopOpacity=".3" /><stop offset="1" stopColor="#0b5c39" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="1400" height="800" fill={`url(#${id}c)`} />
      <g fill="none" stroke={`url(#${id}a)`}>
        {LINES.map((l) => (
          <g key={l.spread} opacity={l.opacity}>
            <path pathLength={1} d={path(l.spread)} strokeWidth={l.width * 6} opacity=".1" style={{ animationDelay: `${l.delay}s` }} />
            <path pathLength={1} d={path(l.spread)} strokeWidth={l.width} style={{ animationDelay: `${l.delay}s` }} />
          </g>
        ))}
      </g>
      <g fill="none" stroke={`url(#${id}b)`}><path pathLength={1} d="M-60 330C520 330 820 372 1460 196" strokeWidth="18" opacity=".16" style={{ animationDelay: ".9s" }} /><path pathLength={1} d="M-60 330C520 330 820 372 1460 196" strokeWidth="3.5" style={{ animationDelay: ".9s" }} /></g>
    </svg>
  );
}

/** The virtual card, wherever it is shown. */
export function CardFace({ lastFour, frozen = false }: { lastFour?: string | null; frozen?: boolean }) {
  return (
    <div className={`relative flex aspect-[1.586] w-full max-w-[420px] flex-col justify-between overflow-hidden rounded-[22px] bg-[linear-gradient(135deg,#0a3a28,#0b2219_55%,#06130e)] p-6 text-white ring-1 ring-white/15 ring-inset ${frozen ? "opacity-60" : ""}`}>
      <Streams className="scale-110" />
      <span className="relative flex items-baseline justify-between"><b className="text-lg font-semibold">Everkeep</b><span className="text-sm text-mint">Virtual card</span></span>
      <span className="tnum relative text-lg tracking-[0.12em]">•••• {lastFour ?? "••••"}</span>
    </div>
  );
}
