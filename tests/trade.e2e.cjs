/* eslint-disable @typescript-eslint/no-require-imports */
// Real-browser check of /trade. Prices, quotes and built trades come from the live Vibed API.
// The wallet is a stand-in with a throwaway key, and /submit is always answered here, so nothing can reach Solana.
// FAKE_FEEDS=1 also answers candles, trades and holders with made-up data, for checking layout when those feeds are down.
const { chromium } = require("playwright");
const { Keypair, VersionedTransaction } = require("@solana/web3.js");
const { ed25519 } = require("@noble/curves/ed25519.js");
const assert = require("node:assert");
const out = process.argv[2], url = process.env.E2E_URL || "http://localhost:3000", BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
let page;
(async () => {
  const kp = Keypair.generate(), browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const problems = [], submits = [], answers = []; let noPrices = null, searchDown = false, mode = "ok", tamper = false, sentHeader = true;
  page.on("pageerror", (e) => problems.push(String(e)));
  page.setDefaultTimeout(20_000); process.on("exit", (code) => { if (code) console.error("last API answers:", answers.slice(-6)); });
  const now = Math.floor(Date.now() / 1000);
  const fake = (path) => {
    let p = 0.000002;
    if (path.includes("/candles")) return { candles: Array.from({ length: 200 }, (_, i) => { const o = p, c = o * (1 + Math.sin(i / 7) * 0.004 + Math.sin(i * 2.3) * 0.006); p = c; return { t: now - (200 - i) * 300, o, h: Math.max(o, c) * 1.003, l: Math.min(o, c) * 0.997, c, v: 4000 + 3000 * Math.abs(Math.sin(i)) }; }) };
    if (path.includes("/trades")) return { trades: Array.from({ length: 30 }, (_, i) => ({ id: String(i), side: i % 3 ? "buy" : "sell", usd: 12.5 * (i + 1), amount: 6e6 * (i + 1), price: p, wallet: kp.publicKey.toBase58(), tx: "x", at: new Date((now - i * 40) * 1000).toISOString() })) };
    return { holders: Array.from({ length: 20 }, (_, i) => ({ wallet: Keypair.generate().publicKey.toBase58(), amount: 1.2e12 / (i + 1), pct: 2.4 / (i + 1) })) };
  };
  await page.route("https://vibed.cards/api/v1/terminal/**", async (route) => {
    const r = route.request(), path = r.url().split("/terminal")[1], json = (status, body) => route.fulfill({ status, json: body, headers: { "access-control-allow-origin": "*" } });
    if (r.headers()["x-vibed-key"]?.slice(0, 8) !== "pk_term_") sentHeader = false;
    if (path === "/submit") { submits.push(r.postDataJSON()); return mode === "ok" ? json(200, { signature: "5".repeat(88), recorded: true }) : mode === "down" ? json(502, { error: { code: "UNAVAILABLE", message: "Solana is busy." } }) : json(400, { error: { code: "REFUSED", message: "The wallet needs a little SOL for the network fee." } }); }
    if (process.env.FAKE_FEEDS && /candles|trades|holders/.test(path)) return json(200, fake(path));
    if (!process.env.FAKE_FEEDS && /candles|trades|holders/.test(path)) return json(502, { error: { code: "UNAVAILABLE", message: "Market data is unavailable right now." } });
    if (noPrices && path === "/tokens") return json(200, { tokens: noPrices });
    if (searchDown && path.startsWith("/search")) return json(502, { error: { code: "UNAVAILABLE", message: "Market data is unavailable right now." } });
    const ask = () => fetch(r.url(), { method: r.method(), headers: { "x-vibed-key": r.headers()["x-vibed-key"], "content-type": "application/json" }, body: r.postData() ?? undefined });
    // The live API has short bad spells. They're replayed on purpose below, so here we wait them out.
    let res = await ask(), text = await res.text();
    for (let i = 0; i < 8 && !/candles|trades|holders/.test(path) && (res.status >= 500 || (path === "/tokens" && text.slice(0, 400).includes('"price":null'))); i++) { await new Promise((ok) => setTimeout(ok, 1500)); res = await ask(); text = await res.text(); } answers.push(`${path} ${res.status} ${text.slice(0, 160)}`);
    return route.fulfill({ status: res.status, body: text, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }).catch(() => {});
  });
  // Without FAKE_FEEDS, Vibed's market feeds are made to fail, and the labelled backups must take over with these made-up answers.
  await page.route("https://api.geckoterminal.com/**", (route) => {
    const u = route.request().url(), f = fake(u.includes("/ohlcv/") ? "/candles" : "/trades"), usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: u.includes("/pools?") ? { data: [{ attributes: { address: "Pool" }, relationships: { base_token: { data: { id: `solana_${BONK}` } } } }] }
      : u.includes("/ohlcv/") ? { data: { attributes: { ohlcv_list: f.candles.map((c) => [c.t, c.o, c.h, c.l, c.c, c.v]).reverse() } } }
      : { data: f.trades.map((t) => ({ id: t.id, attributes: { from_token_address: t.side === "buy" ? usdc : BONK, to_token_address: t.side === "buy" ? BONK : usdc, from_token_amount: String(t.side === "buy" ? t.usd : t.amount), to_token_amount: String(t.side === "buy" ? t.amount : t.usd), price_from_in_usd: "0.000002", price_to_in_usd: "0.000002", volume_in_usd: String(t.usd), tx_hash: "x", tx_from_address: t.wallet, block_timestamp: t.at } })) } });
  });
  await page.route("**/api/trade/holders**", (route) => route.fulfill({ json: fake("/holders") }));
  await page.route("**/api/trade/balances**", (route) => route.fulfill({ json: { lamports: "50000000", usdc: "40250000", token: "123456789000" } }));
  await page.exposeFunction("__signTx", (b64) => {
    const tx = VersionedTransaction.deserialize(Buffer.from(b64, "base64"));
    if (tamper) tx.message.recentBlockhash = Keypair.generate().publicKey.toBase58();
    tx.sign([kp]); return Buffer.from(tx.serialize()).toString("base64");
  });
  await page.addInitScript(([address, key]) => {
    const account = { address, publicKey: new Uint8Array(key), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    let accounts = []; const heard = new Set(), tell = () => heard.forEach((f) => f({ accounts }));
    const wallet = { version: "1.0.0", name: "Phantom", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", chains: ["solana:mainnet"], get accounts() { return accounts; }, features: {
      "standard:connect": { version: "1.0.0", connect: async () => { accounts = [account]; tell(); return { accounts }; } },
      "standard:disconnect": { version: "1.0.0", disconnect: async () => { accounts = []; tell(); } },
      "standard:events": { version: "1.0.0", on: (_, f) => { heard.add(f); return () => heard.delete(f); } },
      "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: async (...inputs) => Promise.all(inputs.map(async (i) => {
        if (window.__refuse) throw new Error("User rejected the request.");
        return { signedTransaction: Uint8Array.from(atob(await window.__signTx(btoa(String.fromCharCode(...i.transaction)))), (c) => c.charCodeAt(0)) };
      })) },
    } };
    const register = ({ register: r }) => r(wallet);
    window.addEventListener("wallet-standard:app-ready", (e) => register(e.detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  }, [kp.publicKey.toBase58(), [...kp.publicKey.toBytes()]]);
  const shot = (n) => out && page.screenshot({ path: `${out}/trade-${n}.png`, fullPage: true });
  const rows = page.locator("tbody tr");

  await page.goto(`${url}/trade`); await rows.first().waitFor(); await shot("list");
  const trending = await rows.count(); assert(trending > 5, "trending has tokens");
  for (const t of ["New", "Stocks"]) { await page.getByRole("button", { name: t, exact: true }).click(); assert(await rows.count() > 5, `${t} has tokens`); }
  await page.getByRole("button", { name: "Market cap" }).click(); assert.equal(await page.locator("th[aria-sort=descending]").count(), 1); await shot("stocks");
  const search = page.getByRole("searchbox");
  await search.fill("wif"); await page.getByRole("link", { name: /dogwifhat/ }).first().waitFor(); await shot("search");
  searchDown = true; await search.fill(BONK); await page.getByRole("link", { name: "Open this address anyway" }).waitFor(); searchDown = false;
  await search.fill("bonk"); await page.locator(`a[href="/trade/${BONK}"]`).first().waitFor(); await search.press("Enter");
  await page.waitForURL(`**/trade/${BONK}`); await page.getByRole("heading", { name: /BONK/ }).waitFor();
  if (!process.env.FAKE_FEEDS) await page.waitForTimeout(3000);
  for (const t of ["1m", "15m", "1h", "4h", "1D", "5m"]) await page.getByRole("button", { name: t, exact: true }).click();
  await page.waitForTimeout(1500);
  const backup = !process.env.FAKE_FEEDS, credit = (n) => page.getByRole("main").getByRole("link", { name: n, exact: true });
  if (backup) await credit("GeckoTerminal").nth(1).waitFor();
  await rows.first().waitFor(); assert.equal(await credit("GeckoTerminal").count(), backup ? 2 : 0, "backup data is labelled, Vibed's isn't");
  await shot("token");
  await page.getByRole("button", { name: "Top holders" }).click(); await page.getByText("2.40%").waitFor(); assert.equal(await credit("Solana").count(), backup ? 1 : 0);

  const panel = page.getByRole("region", { name: "Trade BONK" }), pay = panel.locator("input[inputmode=decimal]");
  await panel.getByRole("button", { name: "Connect wallet" }).click();
  for (const w of ["Solflare", "Backpack"]) await page.getByRole("dialog").getByRole("link", { name: new RegExp(w) }).waitFor();
  await shot("wallets"); await page.getByRole("dialog").getByRole("button", { name: "Phantom" }).click();
  await panel.getByText("Balance $40.25").waitFor();
  await pay.fill("0.5"); await panel.getByText("Buys can be from $1").waitFor();
  await pay.fill("50"); await panel.getByText("more than you have").waitFor();
  await pay.fill("10"); const buy = panel.getByRole("button", { name: "Buy BONK" }).and(page.locator(":enabled"));
  await buy.waitFor(); await shot("quote"); await buy.click();
  await panel.getByText("You bought BONK.").waitFor({ timeout: 20000 });
  assert.equal(await panel.getByRole("link", { name: /Solscan/ }).getAttribute("href"), `https://solscan.io/tx/${"5".repeat(88)}`); await shot("bought");
  const s = submits[0], tx = VersionedTransaction.deserialize(Buffer.from(s.signed_transaction, "base64"));
  assert.deepEqual(Object.keys(s).sort(), ["fingerprint", "mint", "signed_transaction", "wallet"]); assert.equal(s.wallet, kp.publicKey.toBase58());
  const at = tx.message.staticAccountKeys.findIndex((k) => k.equals(kp.publicKey));
  assert(ed25519.verify(tx.signatures[at], tx.message.serialize(), kp.publicKey.toBytes()), "signature covers the untouched trade");

  await panel.getByRole("button", { name: "sell", exact: true }).click(); await panel.getByRole("button", { name: "50%" }).click();
  assert.equal(await pay.inputValue(), "617283.945");
  const sell = panel.getByRole("button", { name: "Sell BONK" }).and(page.locator(":enabled"));
  await sell.waitFor({ timeout: 20000 }); await panel.getByText(/USDC$/).first().waitFor();
  const attempt = async (text) => { await sell.waitFor({ timeout: 20000 }); await sell.click(); await panel.getByText(text).first().waitFor({ timeout: 20000 }); };
  mode = "refuse"; await attempt("needs a little SOL for the network fee");
  mode = "down"; await attempt("may still have gone through"); await shot("unsure");
  const before = submits.length;
  tamper = true; await attempt("Your wallet changed the transaction"); tamper = false;
  await page.evaluate(() => { window.__refuse = true; }); await attempt("You declined the trade");
  assert.equal(submits.length, before, "refused or altered trades are never sent");
  await page.goto(`${url}/trade/notamint`); await page.getByText("mint must be a Solana token address.").waitFor();

  noPrices = Array.from({ length: 12 }, (_, i) => ({ mint: Keypair.generate().publicKey.toBase58(), symbol: `T${i}`, name: "Test", decimals: 6, price: null, trendingRank: i ? null : 1, spark: [] }));
  await page.goto(`${url}/trade`); await page.getByText("isn't sending prices").waitFor(); assert.equal(await rows.count(), 12); noPrices = null;

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [p, n] of [["/trade", "m-list"], [`/trade/${BONK}`, "m-token"]]) {
    await page.goto(url + p); await page.waitForTimeout(3000);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${p} scrolls sideways by ${over}px`); await shot(n);
  }
  assert(sentHeader, "every request carries the key"); assert.deepEqual(problems, []);
  console.log("trade e2e ok, trending:", trending); await browser.close();
})().catch(async (e) => { console.error(e.message.slice(0, 600)); if (out) await page?.screenshot({ path: `${out}/failed.png` }).catch(() => {}); process.exit(1); });
