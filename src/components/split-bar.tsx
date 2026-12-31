import { formatUsd } from "@/lib/money";

export type Part = { label: string; amount: bigint | null; color: string };

/** One bar, one total: shows where every dollar sits. */
export function SplitBar({ parts, onDark = false }: { parts: Part[]; onDark?: boolean }) {
  const total = parts.reduce((a, p) => a + (p.amount ?? 0n), 0n);
  const shown = parts.flatMap((p) => (p.amount ? [{ ...p, amount: p.amount }] : []));
  return (
    <div>
      <div className={`flex h-4 gap-[3px] overflow-hidden rounded-full ${total === 0n ? (onDark ? "bg-white/15" : "bg-line") : ""}`} aria-hidden>
        {shown.map((p) => (
          <div key={p.label} className="min-w-1.5 transition-[flex-grow] duration-500" style={{ flexGrow: Number((p.amount * 10_000n) / total), flexBasis: 0, background: p.color }} />
        ))}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className={`flex items-center gap-2 text-sm ${onDark ? "text-mint/80" : "text-muted"}`}><span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />{p.label}</dt>
            <dd className="tnum mt-1 text-xl font-semibold">{p.amount === null ? "Unavailable" : formatUsd(p.amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
