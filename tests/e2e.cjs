/* eslint-disable @typescript-eslint/no-require-imports */
// Real-browser onboarding check. Needs the app running with a local DATABASE_URL.
// The injected wallet signs with a throwaway key and records transactions instead of sending them.
// The browser's reads of the source networks get stand-in answers; the server's own chain checks are not faked.
const { chromium } = require("playwright");
const { decodeFunctionData, erc20Abi, encodeAbiParameters, numberToHex, parseAbi } = require("viem");
const config = require("../src/lib/networks.json");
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
  const nets = Object.fromEntries(config.networks.map((n) => [n.key, n.testnet])), usdc = { base: 12_500_000n, arbitrum: 84_250_000n };
  const sent = [], uint = (v) => encodeAbiParameters([{ type: "uint256" }], [v]);
  const answer = (net, { method, params }) => {
    if (method === "eth_chainId") return numberToHex(nets[net].chainId);
    if (method === "eth_getBalance") return "0x2386f26fc10000";
    if (method === "eth_call") return params[0].data.startsWith("0x70a08231") ? uint(usdc[net] ?? 0n) : params[0].data.startsWith("0xdd62ed3e") ? uint(0n) : "0x";
    if (method === "eth_blockNumber") return "0x10";
    if (method === "eth_getTransactionReceipt") return { transactionHash: params[0], status: "0x1", blockNumber: "0x1", blockHash: `0x${"1".repeat(64)}`, transactionIndex: "0x0", logs: [], cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", from: account.address, to: nets[net].usdc, contractAddress: null, logsBloom: "0x", type: "0x2" };
    return null;
  };
  for (const [net, n] of Object.entries(nets)) for (const rpc of n.rpc) await page.route((u) => u.href.replace(/\/$/, "") === rpc, (route) => {
    if (net === "polygon") return route.abort();
    const q = route.request().postDataJSON();
    return route.fulfill({ json: { jsonrpc: "2.0", id: q.id, result: answer(net, q) }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.exposeFunction("__send", (chain, tx) => `0x${String(sent.push({ chain: Number(chain), ...tx })).padStart(64, "0")}`);
  await page.addInitScript((address) => {
    let chain = "0x14a34";
    const provider = { on() {}, removeListener() {}, async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "eth_chainId") return chain;
      if (method === "wallet_switchEthereumChain") { chain = params[0].chainId; return null; }
      if (method === "eth_sendTransaction") return window.__send(chain, params[0]);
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
  assert.equal(me.evmAddress, account.address);
  // It should follow the money to Arbitrum, and one unreachable network mustn't break the rest.
  await page.getByText("$84.25").waitFor(); await page.getByText("Unavailable").waitFor({ timeout: 20_000 });
  assert(await page.getByRole("radio", { name: /Arbitrum/ }).isChecked());
  await page.getByLabel("Amount in USDC").fill("25");
  await page.getByRole("button", { name: "Move $25.00" }).and(page.locator(":enabled")).waitFor({ timeout: 20_000 }); await shot("add");
  if (process.env.E2E_TRANSFER) {
    await page.getByRole("button", { name: "Move $25.00" }).click(); await page.waitForURL(/\/app\/add\/.+/, { timeout: 30_000 });
    assert.equal(sent.length, 2); assert(sent.every((t) => t.chain === nets.arbitrum.chainId), "both steps happen on Arbitrum");
    const approve = decodeFunctionData({ abi: erc20Abi, data: sent[0].data }), same = (a, b) => assert.equal(a.toLowerCase(), b.toLowerCase());
    same(sent[0].to, nets.arbitrum.usdc); same(approve.args[0], config.tokenMessenger.testnet); assert.equal(approve.args[1], 25_000_000n);
    const burn = decodeFunctionData({ abi: parseAbi(["function depositForBurn(uint256,uint32,bytes32,address,bytes32,uint256,uint32)"]), data: sent[1].data }).args;
    same(sent[1].to, config.tokenMessenger.testnet); assert.equal(burn[0], 25_000_000n); assert.equal(burn[1], 5); same(burn[3], nets.arbitrum.usdc);
    const after = await page.evaluate(() => fetch("/api/me").then((r) => r.json())); assert.equal(after.transfers[0].source_chain, "arbitrum");
    console.log("transfer from Arbitrum built correctly");
  }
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
    await page.goto(url + p); await page.waitForTimeout(p === "/app/add" ? 2500 : 700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(over <= 0, `${p} scrolls sideways by ${over}px`);
    if (["/", "/app", "/app/card", "/app/vault", "/app/add"].includes(p)) await shot(`m${p.replaceAll("/", "-")}`);
  }
  assert.deepEqual(problems, []);
  console.log("e2e ok", me.evmAddress);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
