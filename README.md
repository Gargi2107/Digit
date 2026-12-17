# Digit

Digit is a React and Vite workspace for researching Indian investments and practising stock trades with virtual money.

## Run locally

Use Node.js 20.19 or later in the 20.x line, or Node.js 22.12 or later. Run these commands from the project directory.

```powershell
npm ci
if ($LASTEXITCODE -eq 0) { npm start -- --host 127.0.0.1 }
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Press `Ctrl+C` in the terminal to stop the server. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

Run `npm ci` on first setup or after `package-lock.json` changes. Stop any running Digit dev server before reinstalling dependencies, since Windows can lock the Rolldown native module while Vite is running. For regular development, run `npm start -- --host 127.0.0.1`.

## What you can do

- **Stocks** — Search 12 NSE-listed companies, filter by sector, save a watchlist, and explore price charts and market details.
- **Paper trading** — Review and confirm simulated buys and sells. Each portfolio starts with ₹10,00,000 in virtual cash and tracks holdings, realised and unrealised profit or loss, and order history.
- **Mutual funds** — Search Indian schemes and view published NAV history and changes over one month, three months, six months, and one year.
- **Bonds** — Explore fixed-income basics, estimate coupon payments, and access RBI Retail Direct.

## Market data and accounts

The Vite server exposes `/api/market/` and fetches NSE stock history from Yahoo Finance and mutual fund data from MFapi.in. Both feeds work without a market-data API key. Stock reference prices may be delayed. If the stock feed is unavailable, select **Sample data** on the Stocks page to continue practising. Market and sample orders use separate portfolios.

Guest portfolios are stored in IndexedDB for the current browser and site address. Signed-in portfolios use Supabase and sync through the Node API. Any portfolios previously saved by a signed-in user stay in that browser's IndexedDB. The cloud portfolio starts separately.

## Set up cloud portfolios

1. Open your Supabase project's **SQL Editor** and run [the portfolio migration](supabase/migrations/20261214000100_digit_portfolios.sql) once. Then run the [stock order migration](supabase/migrations/20261217000100_async_stock_orders.sql) once. Existing orders become filled.
2. Copy `.env.example` to `.env.local`. Set `DIGIT_DATABASE_URL` to the **Session pooler** connection string, with the database password URL-encoded. Set `DIGIT_FIREBASE_PROJECT_ID` to the project ID used by [`src/firebase.js`](src/firebase.js). Keep `.env.local` private. [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres)
3. Start the development server. Sign in and open **Paper portfolio**. Market and sample portfolios sync independently for each Firebase account. [Firebase Authentication setup](https://firebase.google.com/docs/auth/web/password-auth)

## Preview a production build locally

```powershell
npm run build
npm run preview -- --host 127.0.0.1
```

Open the address printed in the terminal, usually [http://127.0.0.1:4173](http://127.0.0.1:4173). The build writes to `dist/`. Vite Preview is intended for local checks. A deployment also needs a server for `/api/market/` and `/api/portfolio`, plus SPA routing for direct links such as `/stocks/TCS`. [Vite build and preview documentation](https://vite.dev/guide/static-deploy.html)

## Running stock orders

From the project root, keep three terminals open. Start the app with `npm start`, the mock broker with `npm run broker`, and the stock worker with `npm run worker`. The worker loads the server settings from `.env.local`. To see a reservation, start the app and broker first, submit a stock order and reload the portfolio, then start the worker. The pending order settles automatically.

For hosted use, run `npm run worker` as a persistent Node process with the same environment-specific database credentials as the Portfolio API. To use the Vercel broker, set `DIGIT_MOCK_BROKER_URL` to the HTTPS deployment origin and `DIGIT_MOCK_BROKER_PATH=/api/mock-broker` on the worker. A protected broker deployment also needs its automation bypass secret on that worker. Apply the migration and finish switching every order-writing API instance to this version before accepting asynchronous orders. A stopped worker leaves orders pending until processing resumes.
