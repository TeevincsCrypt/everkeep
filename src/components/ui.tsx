"use client";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef } from "react";
import { Loader2, X } from "lucide-react";

const looks = {
  primary: "bg-pine text-paper hover:bg-leaf-dark",
  soft: "bg-mint text-pine hover:bg-[#c8e6d0]",
  quiet: "bg-white text-ink ring-1 ring-inset ring-line hover:bg-surface",
  light: "bg-white text-ink hover:bg-mint",
  glass: "bg-white/10 text-white ring-1 ring-inset ring-white/25 hover:bg-white/20",
  danger: "bg-rust-soft text-rust hover:bg-[#f3d0c8]",
};
export type Look = keyof typeof looks;
export const buttonClass = (look: Look = "primary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-colors disabled:opacity-50 ${looks[look]}`;

export function Button({ look, busy, children, className = "", ...p }: ComponentProps<"button"> & { look?: Look; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={`${buttonClass(look)} ${className}`}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
export const ButtonLink = ({ look, className = "", ...p }: ComponentProps<typeof Link> & { look?: Look }) => <Link {...p} className={`${buttonClass(look)} ${className}`} />;

const tones = { good: "bg-mint text-leaf-dark", wait: "bg-amber-soft text-amber", bad: "bg-rust-soft text-rust", plain: "bg-surface text-muted" };
export type Tone = keyof typeof tones;
export const Pill = ({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium ${tones[tone]}`}>{children}</span>
);
export const Notice = ({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) => (
  <div role={tone === "bad" ? "alert" : "status"} className={`rounded-field px-4 py-3 text-[15px] leading-relaxed ${tones[tone]}`}>{children}</div>
);

export function Field({ label, hint, ...p }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-medium">{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-h` : undefined} {...p}
        className={`h-12 w-full rounded-field bg-white px-4 text-base ring-1 ring-inset ring-line placeholder:text-muted/60 focus:outline-2 focus:outline-leaf ${p.className ?? ""}`} />
      {hint && <p id={`${id}-h`} className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Page({ title, intro, children, action }: { title: ReactNode; intro?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-28 sm:px-8 md:pt-10 md:pb-16">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[34px] leading-[1.05] font-medium md:text-[46px]">{title}</h1>
          {intro && <p className="mt-2 max-w-xl text-muted">{intro}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
export const Section = ({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`mt-10 ${className}`}>
    <div className="mb-3 flex items-center justify-between gap-4"><h2 className="text-xl font-medium">{title}</h2>{action}</div>
    {children}
  </section>
);
export const Empty = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="rounded-card bg-white px-6 py-9 sm:px-8">
    <p className="font-semibold">{title}</p>
    <p className="mt-1 max-w-lg text-muted">{children}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);
export const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-6 border-b border-line py-3 last:border-0">
    <dt className="text-muted">{label}</dt><dd className="tnum min-w-0 text-right font-medium break-words">{children}</dd>
  </div>
);

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-card bg-white p-6 text-ink max-sm:mb-4 sm:p-7">
      {open && (
        <>
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-2xl font-medium">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-m-2 grid size-11 place-items-center rounded-lg text-muted hover:bg-surface"><X className="size-5" /></button>
          </div>
          {children}
        </>
      )}
    </dialog>
  );
}

export const Logo = ({ onDark = false, name = "Everkeep" }: { onDark?: boolean; name?: string }) => (
  <span className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="10" fill={onDark ? "#d9efdf" : "#0f3427"} /><path d="M9 9h14v4H9zM9 14.500h9v4H9zM9 20h14v4H9z" fill={onDark ? "#0f3427" : "#d9efdf"} /><path d="M19.500 14.500H23v4h-3.500z" fill={onDark ? "#d39c22" : "#f0c75e"} /></svg>
    {name}
  </span>
);
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const when = (d: string) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
