/** Maps a raw card merchant descriptor to the public company behind it. */
const RULES: [RegExp, string, string][] = [
  [/\b(apple( store|\.com)?|itunes)\b/i, "AAPL", "Apple"],
  [/\bnvidia\b/i, "NVDA", "NVIDIA"],
  [/\btesla\b/i, "TSLA", "Tesla"],
  [/\b(microsoft|msft|xbox|linkedin)\b/i, "MSFT", "Microsoft"],
  [/\b(amazon|amzn|audible|twitch|whole ?foods)\b/i, "AMZN", "Amazon"],
  [/\b(facebk|facebook|instagram|meta (ads|platforms|quest))\b/i, "META", "Meta"],
  [/\b(google|youtube)\b/i, "GOOGL", "Alphabet"],
  [/\bnetflix\b/i, "NFLX", "Netflix"],
  [/\bmcdonald'?s?\b/i, "MCD", "McDonald's"],
  [/\bcoca.?cola\b/i, "KO", "Coca-Cola"],
];

export function matchMerchant(descriptor: string | null | undefined) {
  // Farm stands and vineyards are not Apple.
  if (!descriptor || /apple ?(bee|wood|garth|seed|valley|farm|orchard)/i.test(descriptor)) return null;
  const hit = RULES.find(([re]) => re.test(descriptor));
  return hit ? { ticker: hit[1], company: hit[2] } : null;
}

export type Suggestion = { ticker: string; reason: "merchant" | "preference" } | null;

/** Which asset to suggest. Suggestions never buy anything by themselves. */
export function suggestAsset(descriptor: string | null, supported: string[], preferred: string[]): Suggestion {
  const m = matchMerchant(descriptor);
  if (m && supported.includes(m.ticker)) return { ticker: m.ticker, reason: "merchant" };
  const p = preferred.find((t) => supported.includes(t));
  return p ? { ticker: p, reason: "preference" } : null;
}
