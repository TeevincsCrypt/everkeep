# Keys and accounts you need

Put these in Vercel under Project → Settings → Environment Variables, or in `.env.local` on your computer. Don't put them in chat, GitHub or any `NEXT_PUBLIC_` name.

| What | Where to get it | Variable | Mode | Without it |
| --- | --- | --- | --- | --- |
| Postgres database | Supabase → Connect → Transaction pooler | `DATABASE_URL` | One per environment | Nobody can sign in |
| Session and schedule secrets | `openssl rand -hex 32`, twice | `SESSION_SECRET`, `CRON_SECRET` | Different per environment | Nobody can sign in; background work stops |
| Fee wallet | `npm run relayer:new`, then send it SOL | `SOLANA_FEE_PAYER_PRIVATE_KEY` | New wallet for mainnet | Transfers can't start until this is set and funded |
| Vibed API key | vibed.cards/developers | `VIBED_API_KEY` | `vbd_test_` with devnet, `vbd_live_` with mainnet | Cards are switched off |
| Vibed webhook secret | Same page, after saving `<app>/api/webhooks/vibed` | `VIBED_WEBHOOK_SECRET` | Matches the API key | Card updates arrive only when the app checks |
| Vibed Terminal key (`pk_term_`) | Terminal tab on the same page | `TOKENIZED_STOCK_API_KEY` | Mainnet only | Stock buying is off |
| Solana RPC | Helius, QuickNode or Triton | `SOLANA_RPC_URL` | Match the network | The public endpoint works for testing but is rate limited |
| Source network RPCs (optional) | Alchemy or QuickNode | `BASE_RPC_URL`, `ETHEREUM_RPC_URL`, `ARBITRUM_RPC_URL`, `OPTIMISM_RPC_URL`, `POLYGON_RPC_URL`, `AVALANCHE_RPC_URL`, and `NEXT_PUBLIC_BASE_RPC_URL` for the browser | Match the network | Public endpoints are used |
| Launch access | You choose: empty, a list of sign-in wallet addresses, or `open` | `MONEY_ACCESS` | Mainnet only | Nobody can move real money |
| Token mint (optional) | After your token exists | `NEXT_PUBLIC_EVERKEEP_TOKEN_MINT` | Mainnet | Not shown |

`NEXT_PUBLIC_BASE_RPC_URL` is visible in the browser, so restrict that key to your domain. Circle's CCTP needs no key.
