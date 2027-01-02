# Everkeep

**Your money moves. Your future grows.**

Everkeep brings USDC from Base, Ethereum, Arbitrum, Optimism, Polygon or Avalanche to Solana, puts it on a virtual card, and turns the spare change from each purchase into investing money. You approve every investment yourself.

Built for the Vibed Solana Hackathon. Main track: **Bring Users to Solana**. Second track: **Cards**.

## How it works

1. **Connect** MetaMask, or another browser wallet. Signing in is a free signature.
2. **Set up Solana.** Everkeep makes a wallet in your browser, or you link Phantom, Solflare or Backpack.
3. **Move USDC** with Circle's CCTP V2. USDC is burned on the network it comes from and issued on Solana, with no wrapped tokens. Everkeep pays the Solana side.
4. **Get SOL for fees.** The first arrival of 5 USDC or more brings a small amount of SOL, once per person.
5. **Decide the split** between spending and investing.
6. **Get a virtual card** from Vibed, paid from your spending money. Online, Apple Pay and Google Pay.
7. **Round up.** Spend $8.40 and $0.60 moves from your investing reserve into your Change Vault.
8. **Invest** your change, or money you set aside, in tokenized stocks, after seeing the price and signing with your own wallet.

## Sending money out

`/app/send` sends USDC from the person's own wallet to any Solana address. They pick which money it comes from, see the full address again before approving, and sign with their own wallet. Everkeep pays the network fee. If the recipient has never held USDC, the sender pays a small SOL deposit to open their account (0.00075 SOL when this was written), because whoever owns that account could otherwise close it and keep Everkeep's deposit. The browser checks that the transaction pays exactly that amount to exactly that address before it is signed.

## Trading terminal

`/trade` is a dark trading terminal built on Vibed's Terminal API: token lists, search, charts, latest trades, top holders, and buying and selling with USDC. People connect Phantom, Solflare or Backpack, and that wallet signs every trade. The name, logo, accent colour and fee come from the Vibed panel.

If Vibed's chart, trade or holder feeds are down, the page uses GeckoTerminal for charts and trades and reads holders from Solana, and says so under the data. The holder list needs a private `SOLANA_RPC_URL` such as Helius, because Solana's public endpoint refuses that lookup.

It runs on Solana mainnet only, so the demo site forwards `/trade` to the real one. Before anything is sent, Everkeep checks that the wallet didn't alter the trade and that the price didn't worsen by more than 1% after the quote. `node tests/trade.e2e.cjs` checks it in a real browser and never sends a trade.

## Who holds what

| Money | Held by |
| --- | --- |
| USDC, investing reserve, Change Vault, stock tokens | You, in your own Solana wallet |
| Virtual card balance | The card provider, as a prepaid balance |
| SOL for network fees | You, once it is sent |

Reserves are labels Everkeep keeps over USDC in your wallet. Everkeep respects them, but they can't stop you sending that USDC from another app. If that happens, the app says so.

Everkeep never receives a wallet key. The 12 words are made in the browser, encrypted with your password (AES-GCM, PBKDF2 with 600,000 rounds) and stored on that device only. Lose the words and the device, and nobody can recover the wallet.

## Vibed integration

| Feature | Where |
| --- | --- |
| Live pricing, shown before you pay | `src/server/vibed.ts`, `/api/card/pricing` |
| Card issue and top-up through payments, paid in USDC on Solana | `src/server/cards.ts` |
| Reveal, freeze, one-time codes, Apple Pay and Google Pay links | `/api/card/[id]` |
| Signed webhooks for transactions, payments, top-ups and codes | `src/server/webhooks.ts` |
| Terminal API for tokenized stocks, signed by the user | `src/server/stocks.ts`, `src/server/investments.ts` |
| Sandbox simulation, always labelled as a test | Card page, test network only |

## Money and security

- Amounts are whole numbers (millionths of a dollar), never floating point.
- Every movement is a balanced double entry. Postgres refuses unbalanced, edited or negative entries.
- Card and network steps can be repeated safely. Vibed requests carry an idempotency key.
- Webhook signatures are checked on the raw body. Each event only prompts a fresh read from Vibed, so forged, repeated or late events can't move money.
- The fee wallet co-signs only the exact message it issued, once the user has signed it.
- Nothing is marked complete until it is confirmed on-chain or by Vibed. If a service isn't configured, the feature is off, not faked.

## Run it locally

Needs Node 22 and Postgres.

```bash
npm install
cp .env.example .env.local        # fill in DATABASE_URL, SESSION_SECRET, CRON_SECRET
npm run relayer:new               # makes the fee wallet, prints its address to fund
DATABASE_URL=... npm run db:migrate
npm run dev
```

```bash
DATABASE_URL=... npm test                              # use a throwaway database
LIVE=1 npx vitest run tests/live-chain.test.ts         # compares our mint with real ones; add NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta for mainnet
node tests/e2e.cjs ./shots                             # browser journey; needs Playwright and a running app
```

Setup for hosting is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The keys you need are in [docs/CREDENTIALS.md](docs/CREDENTIALS.md).

## Built with

Next.js 16, React 19, TypeScript, Tailwind 4, Postgres, Circle CCTP V2, Solana, viem, Vibed Cards API and Vibed Terminal API.

```
db/migrations   tables, ledger rules, row level security
src/app         pages and API routes
src/server      ledger, transfers, cards, investing, webhooks (server only)
src/lib         money maths, chain settings, browser wallet
tests           unit, database, on-chain comparison and browser checks
```

## Known limits

- Tokenized stocks trade on Solana mainnet only, so buying is off on the test network. They aren't available to everyone and may not carry shareholder rights.
- Vibed's docs don't say how a refund points to its purchase. Everkeep matches on shop and exact amount. Partial refunds leave the round-up in place.
- Sending out is USDC on Solana only, with no memo, so it doesn't suit exchanges that require one.
- Browser wallets only. There is no WalletConnect yet, so on a phone use the browser inside your wallet app.
- A card payment that arrives but fails at the provider is flagged in the server log and to the user. There is no admin screen.

Everkeep is not a bank or a broker and doesn't give investment advice. Balances are not insured.
