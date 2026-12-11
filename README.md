# Trade Journal

A self-hosted journal for crypto futures traders. Sync or import your Binance history, review every trade, track P2P cash flow in and out of the exchange, and see which sessions and habits actually make you money.

Built with **SvelteKit 2 (Svelte 5 runes)** on the front end and **Convex** as a reactive, typed backend.

## Features

- **Dashboard**: a Simple view for the headline numbers and a Detailed view with the equity curve, PnL calendar, PnL by coin, Long/Short split, and deposits and withdrawals. Daily totals match Binance, and a UTC/LKR (Colombo time) toggle re-buckets trades into the right calendar day.
- **Trades**
  - Sync automatically from the Binance API (see [Binance sync](#binance-sync)), or import Futures _Trade History_ CSV exports. Partial fills are merged into one position and duplicates are skipped by order ID.
  - Import _Transaction History_ CSV exports to reconcile daily account PnL: trading fees, funding and insurance clearance are reported separately from trade PnL, and transfers are excluded.
  - Entry price, entry time and duration are derived for imported trades, and PnL can also be shown in LKR at your latest ledger exchange rate.
  - Combine partial closes into a single trade group with net PnL and remaining quantity.
  - Journal fields for strategy, timeframes, confidence, risk %, and pre-/post-trade notes.
- **P2P Ledger**
  - Import Binance C2C order history, or sync completed P2P orders from the API.
  - Track fiat deposits and withdrawals, and allocate withdrawals against the deposits they release (many-to-many), so you always know your open balance.
- **Portfolio**: a live Futures account snapshot and the full Spot history, including Simple Earn.
- **Liquidations**: log liquidations manually or from a trade marked as liquidated, and keep them in sync with the trade log. Liquidations that Binance reports as forced orders are marked automatically during sync.
- **Sessions**: break down performance by market session (Asian, London, NY, overnight, or your own custom window), with a daily journal.
- **Mistakes**: keep a journal of recurring mistakes and link them to trades.
- **Auth and multi-user**: email/password sign-in via Convex Auth. Every query and mutation is scoped to the signed-in user.
- Light and dark themes, and a collapsible sidebar.

## Tech stack

| Layer    | Choice                                                    |
| -------- | --------------------------------------------------------- |
| Frontend | SvelteKit 2, Svelte 5, Tailwind CSS 4, SVG charts         |
| Backend  | Convex (database, server functions, auth)                 |
| Auth     | `@convex-dev/auth` (Password provider) + httpOnly cookies |
| Parsing  | PapaParse                                                 |
| Testing  | Vitest + `convex-test` (in-memory backend)                |
| Hosting  | Vercel (`adapter-vercel`)                                 |

## Project structure

```
convex/              Backend: schema, queries and mutations, auth
  lib/               Shared domain logic (trade grouping, import, liquidation sync)
  binance*.ts        Binance Futures, Spot and P2P sync, run hourly by crons.ts
  *.test.ts          Backend tests running against an in-memory Convex
src/
  hooks.server.ts    Session handling and token refresh
  lib/utils/         Binance / C2C CSV parsers, session helpers
  lib/components/    Sidebar, dialogs, dashboard charts
  routes/(app)/      Authenticated pages: dashboard, trades, ledger, ...
  routes/api/        CSV import endpoints
```

## Getting started

**Prerequisites:** Node.js 20+ and a free [Convex](https://convex.dev) account.

```sh
git clone <this-repo>
cd trade-journal
npm install
```

1. **Start Convex.** This creates a dev deployment and writes `CONVEX_DEPLOYMENT` and the URL to `.env.local`:

   ```sh
   npx convex dev
   ```

2. **Configure auth** on the Convex deployment. This one-time step generates `JWT_PRIVATE_KEY`, `JWKS`, and `SITE_URL`:

   ```sh
   npx @convex-dev/auth
   ```

3. **Set the app's env vars.** Copy `.env.example` to `.env` and set `PUBLIC_CONVEX_URL` to your deployment URL.

4. **Run the app** in a second terminal:

   ```sh
   npm run dev
   ```

   Open <http://localhost:5173> and create an account.

## Importing data

| Data             | Where to export it in Binance                   | Import page      |
| ---------------- | ----------------------------------------------- | ---------------- |
| Futures trades   | Orders → Futures → Trade History → Export (CSV) | `/trades/import` |
| Futures costs    | Orders → Futures → Transaction History → Export | `/trades/import` |
| P2P / C2C orders | Orders → P2P → Order History → Export (CSV)     | `/ledger/import` |

Imports run in your browser, and the parsed rows are sent to your own Convex deployment. You can re-import the same file safely, because rows whose order ID already exists are skipped.

The trade import page detects which kind of export you dropped in. Transaction History exports need their timezone, which is read from the filename when Binance includes it, otherwise you pick it.

## Binance sync

The Convex backend can pull Futures fills, realized PnL, funding, commissions and forced (liquidation) orders, Spot fills and completed P2P orders straight from the Binance API. It runs every hour, and Settings has a **Sync now** button.

One deployment syncs one Binance account into one journal account. Create a Binance API key with **read-only** permissions, then set these on the Convex deployment (never in the app's `.env`):

```sh
npx convex env set BINANCE_API_KEY <key>
npx convex env set BINANCE_API_SECRET <secret>
npx convex env set BINANCE_JOURNAL_USER_ID <your account ID from Settings>
# Optional: markets to read fills for, comma-separated
npx convex env set BINANCE_FUTURES_SYMBOLS BTCUSDT,ETHUSDT
npx convex env set BINANCE_SPOT_SYMBOLS BTCUSDT
```

Requests are signed on the server, and the key never reaches the browser. Binance blocks API requests from some regions, including the US. If sync fails with HTTP 451, create the Convex deployment in a region Binance serves, such as EU.

## Scripts

| Command          | Purpose                      |
| ---------------- | ---------------------------- |
| `npm run dev`    | Start the dev server         |
| `npm run build`  | Production build             |
| `npm test`       | Run backend and parser tests |
| `npm run check`  | Type-check (svelte-check)    |
| `npm run lint`   | Prettier + ESLint            |
| `npm run format` | Format with Prettier         |

## Deployment

1. Deploy the backend:

   ```sh
   npx convex deploy
   ```

2. Import the repo into Vercel and set `PUBLIC_CONVEX_URL` to the production deployment URL.
3. On the production Convex deployment, set `SITE_URL` to your Vercel domain:

   ```sh
   npx convex env set SITE_URL https://your-app.vercel.app --prod
   ```

## License

[MIT](LICENSE)

## Disclaimer

This is a personal journaling tool, not financial advice. It is not affiliated with Binance.
