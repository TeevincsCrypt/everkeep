/* eslint-disable @typescript-eslint/no-require-imports */
// Real-browser onboarding check. Needs the app running with a local DATABASE_URL.
// The injected wallet signs with a throwaway key; chain calls are not faked.
const { chromium } = require("playwright");
const { privateKeyToAccount, generatePrivateKey } = require("viem/accounts");
const assert = require("node:assert");
const out = process.argv[2], url = process.env.E2E_URL || "http://localhost:3000";
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["clipboard-read", "clipboard-write"] });
  const account = privateKeyToAccount(generatePrivateKey());
  const page = await ctx.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.exposeFunction("__sign", (raw) => account.signMessage({ message: { raw } }));
  await page.addInitScript((address) => {
    const provider = { on() {}, removeListener() {}, async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "eth_chainId") return "0x14a34";
      if (method === "personal_sign") return window.__sign(params[0]);
      throw Object.assign(new Error("unsupported " + method), { code: 4200 });
    } };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: "1", name: "MetaMask", rdns: "io.metamask", icon: "" }, provider } }));
    window.addEventListener("eip6963:requestProvider", announce);
  }, account.address);
  const shot = (n) => out && page.screenshot({ path: `${out}/${n}.png`, fullPage: true });

  await page.goto(url); await shot("landing");
  await page.getByRole("link", { name: "Start with USDC" }).click();
  await page.getByRole("button", { name: /MetaMask/ }).click();
  await page.getByRole("button", { name: "Create a new wallet" }).click();
  const words = (await page.locator("ol li span:nth-child(2)").allTextContents()).slice(-12);
  assert.equal(words.length, 12); await shot("words");
  await page.getByRole("button", { name: "I've saved them" }).click();
  for (const input of await page.locator("form input").all()) {
    const label = await page.locator(`label[for="${await input.getAttribute("id")}"]`).textContent();
    await input.fill(words[Number(label.match(/\d+/)[0]) - 1]);
  }
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel("Repeat password").fill("correct horse battery");
  await page.getByRole("button", { name: "Finish setup" }).click();
  await page.waitForURL("**/app/add"); await page.getByRole("heading", { name: "Move USDC to Solana" }).waitFor();
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  assert(!words.some((w) => w.length > 5 && stored.includes(w)), "recovery words must not be stored in the clear");
  const me = await page.evaluate(() => fetch("/api/me").then((r) => r.json()));
  assert.equal(me.baseAddress, account.address);
  await page.waitForTimeout(1500); await shot("add");
  // Optional: fill the local test database so populated layouts can be checked by eye.
  if (process.env.E2E_SEED) require("node:child_process").execSync(process.env.E2E_SEED, { env: { ...process.env, SEED_ADDRESS: account.address }, stdio: "inherit" });
  for (const p of ["", "/card", "/allocate", "/vault", "/portfolio", "/activity", "/settings"]) {
    await page.goto(`${url}/app${p}`); await page.locator("h1").waitFor(); await shot(`app${p.replace("/", "-")}`);
  }
  await page.getByRole("button", { name: "Show recovery words" }).click();
  await page.getByLabel("Wallet password").fill("wrong password");
  await page.getByRole("button", { name: "Show words" }).click();
  await page.getByText("That password isn't right.").waitFor();
  await page.getByLabel("Wallet password").fill("correct horse battery");
  await page.getByRole("button", { name: "Show words" }).click();
  await page.getByText(words[0], { exact: true }).first().waitFor();

  // Attacks
  const anon = await browser.newContext(); const post = (c, path, data, origin = url) => c.request.post(url + path, { data, headers: { origin } });
  assert.equal((await anon.request.get(`${url}/api/me`)).status(), 401);
  assert.equal((await post(anon, "/api/transfers", { amount: "5" })).status(), 401);
  assert.equal((await post(ctx, "/api/auth/logout", {}, "https://evil.example")).status(), 403);
  assert.equal((await anon.request.get(`${url}/api/cron/reconcile`)).status(), 401);
  const n = await (await post(anon, "/api/auth/nonce", { purpose: "signin", address: account.address })).json();
  const wrong = await privateKeyToAccount(generatePrivateKey()).signMessage({ message: n.message });
  assert.equal((await post(anon, "/api/auth/verify", { address: account.address, nonce: n.nonce, signature: wrong })).status(), 401);
  const good = await account.signMessage({ message: n.message });
  assert.equal((await post(anon, "/api/auth/verify", { address: account.address, nonce: n.nonce, signature: good })).status(), 401, "a used code can't be replayed");

  await page.setViewportSize({ width: 390, height: 844 });
  for (const p of ["/", "/start", "/app", "/app/add", "/app/card", "/app/allocate", "/app/vault", "/app/portfolio", "/app/activity", "/app/settings"]) {
    await page.goto(url + p); await page.waitForTimeout(700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(over <= 0, `${p} scrolls sideways by ${over}px`);
    if (["/", "/app", "/app/card", "/app/vault"].includes(p)) await shot(`m${p.replaceAll("/", "-")}`);
  }
  assert.deepEqual(problems, []);
  console.log("e2e ok", me.baseAddress);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
