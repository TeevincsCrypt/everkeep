"use client";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, explain } from "@/lib/api";
import type { Overview } from "@/lib/types";
import { Button, Notice } from "./ui";

const Ctx = createContext<{ data: Overview; refresh: () => Promise<void> } | null>(null);
export function useOverview() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOverview needs OverviewProvider");
  return v;
}

export function OverviewProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const refresh = useCallback(async () => {
    try {
      const d = await api<Overview>("/me");
      if (!d.solanaAddress) return router.replace("/start");
      setData(d);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return router.replace("/start");
      setError(explain(e));
    }
  }, [router]);
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), 20_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refresh]);

  if (!data)
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pt-10 sm:px-8">
        {error ? <div className="space-y-4"><Notice tone="bad">{error}</Notice><Button look="quiet" onClick={refresh}>Try again</Button></div>
          : <div className="animate-pulse space-y-4" aria-label="Loading your account"><div className="h-9 w-48 rounded-lg bg-surface" /><div className="h-44 rounded-card bg-surface" /><div className="h-64 rounded-card bg-surface" /></div>}
      </div>
    );
  return <Ctx value={{ data, refresh }}>{error && <div className="px-4 pt-4 sm:px-8"><Notice tone="wait">Showing your last known figures. {error}</Notice></div>}{children}</Ctx>;
}
