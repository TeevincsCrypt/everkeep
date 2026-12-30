// Read-only check that Vibed accepts VIBED_API_KEY. Never prints the key and never fails the build.
const key = process.env.VIBED_API_KEY ?? "", mainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta";
const say = (m) => console.log(`Vibed check: ${m}`);
if (!key) say("no API key set, cards are off");
else if (key !== key.trim()) say("PROBLEM: the key has spaces or line breaks around it");
else if (!key.startsWith(mainnet ? "vbd_live_" : "vbd_test_")) say(`PROBLEM: this network needs a key starting ${mainnet ? "vbd_live_" : "vbd_test_"}`);
else {
  try {
    const res = await fetch("https://vibed.cards/api/v1/balance", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    const data = await res.json().catch(() => null);
    say(res.ok ? `key accepted, livemode ${data?.livemode}` : `PROBLEM: HTTP ${res.status} ${data?.error?.code ?? data?.code ?? ""}`);
  } catch (e) {
    say(`couldn't reach Vibed (${e.name})`);
  }
}
const secret = process.env.VIBED_WEBHOOK_SECRET ?? "";
say(!secret ? "no webhook secret set" : secret !== secret.trim() ? "PROBLEM: the webhook secret has spaces or line breaks around it" : "webhook secret set");
