# Deploying Everkeep

Start on the test network. Move to mainnet only after a full test journey works.

## 1. Database

1. Create a Supabase project and copy the **Transaction pooler** connection string.
2. Each production deploy on Vercel applies new migrations before building, and stops if one fails. Anywhere else, run `DATABASE_URL="..." npm run db:migrate`.

Row level security is on for every table with no public policies, so Supabase's public API can't read anything. The app must connect as the role that owns the tables. A dedicated role with only `usage` and `create` on the `public` schema is enough.

## 2. Vercel

1. Import the GitHub repository. Next.js is detected automatically.
2. Add the variables from [CREDENTIALS.md](CREDENTIALS.md). Set `NEXT_PUBLIC_APP_URL` to the exact production address, with no slash at the end.
3. Deploy. Redeploy after changing any `NEXT_PUBLIC_` variable, because those are fixed at build time.

`vercel.json` runs `/api/cron/reconcile` every 15 minutes to finish transfers and payments people walked away from. The same work also runs whenever someone opens the app.

## 3. Fee wallet

1. Run `npm run relayer:new` and send SOL to the address it prints. Test SOL is free at faucet.solana.com.
2. Copy the key from `.env.local` into Vercel, then redeploy.
3. Keep only a small balance there and top it up. By default each new user costs 0.005 SOL plus fees and account rent, for up to 100 people a day.

## 4. Vibed

1. At vibed.cards/developers, create a sandbox key and set `VIBED_API_KEY`.
2. Set the webhook address to `https://<your app>/api/webhooks/vibed` and copy the secret into `VIBED_WEBHOOK_SECRET`.
3. Redeploy and send a test event.

## 5. Test journey

- [ ] Get Base Sepolia ETH, and test USDC from faucet.circle.com
- [ ] Sign in, set up a Solana wallet, move 10 USDC, see it arrive
- [ ] See the SOL arrive, once
- [ ] Split between spending and investing
- [ ] Get a test card, switch it on, simulate an $8.40 purchase
- [ ] See $0.60 in the Change Vault and the purchase in Activity
- [ ] Decline a purchase and check that nothing is saved

## 6. Mainnet

Use a separate Vercel project and a separate database. Set `NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta`, a paid Solana RPC, a new fee wallet, the live Vibed key and webhook secret, and the Terminal key. Make the first transfer, card and stock purchase yourself with small amounts. Get legal advice on where you can offer cards and tokenized stocks.
