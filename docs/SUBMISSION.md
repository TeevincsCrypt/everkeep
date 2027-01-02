# Hackathon submission

**Name:** Everkeep

**Tagline:** Your money moves. Your future grows.

**Tracks:** Bring Users to Solana (main), Cards

**Short description**

Everkeep takes someone holding USDC on Base, Ethereum, Arbitrum, Optimism, Polygon or Avalanche and gives them a working financial life on Solana. They connect MetaMask, get a Solana wallet they control, and move real USDC with Circle's CCTP. Everkeep covers the network fees, so they never have to buy SOL first. They then fund a Vibed virtual card and spend. Each purchase is rounded up, and the spare change is set aside for tokenized stocks they choose and approve themselves. They can also set USDC aside and invest it directly, with no card needed.

There is also a trading terminal for any Solana token, with search, charts, latest trades and top holders, signed by the person's own Phantom, Solflare or Backpack. And money is never stuck: people can send their USDC to any Solana address, with Everkeep paying the network fee.

**Why it belongs on Solana**

Most people outside Solana have no reason to cross and no SOL when they arrive. Everkeep gives them a reason, a card and an investing habit, and removes the SOL problem. Spare change only makes sense to invest when fees are tiny.

**How it uses Vibed**

- Cards API: live pricing, card issue and top-ups paid in USDC on Solana, reveal, freeze, one-time codes, Apple Pay and Google Pay links, transactions
- Signed webhooks: card activity drives the round-ups
- Terminal API: tokenized-stock routes in the app, and the full trading terminal at `/trade`, both signed by the user's own wallet

**What is original**

The card is the start of the habit, not the product. One purchase connects spending to investing, the round-up never overdraws the card, and the app always shows who holds each part of the money.
