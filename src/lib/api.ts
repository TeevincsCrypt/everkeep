"use client";
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}
export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
    headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  }).catch(() => { throw new ApiError("We couldn't reach Everkeep. Check your connection and try again.", 0); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status, data.code);
  return data as T;
}
/** Plain words for wallet and network errors. */
export function explain(e: unknown): string {
  const x = e as { code?: number; name?: string; shortMessage?: string; message?: string; cause?: { code?: number; name?: string } };
  if (x?.code === 4001 || x?.cause?.code === 4001 || /reject|denied/i.test(x?.message ?? "")) return "You declined the request in your wallet. Nothing was sent.";
  if (/insufficient funds/i.test(x?.message ?? "")) return "Your wallet needs a little of that network's own coin to pay its fee.";
  return x?.shortMessage ?? x?.message ?? "Something went wrong. Please try again.";
}
