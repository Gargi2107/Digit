# Digit architecture

Last updated: 2026-12-17

## Components

| Component | Responsibility |
| --- | --- |
| React and Vite frontend | Renders research, account, order review, and portfolio screens. Sends authenticated portfolio requests and stores watchlist and mode preferences locally. |
| Firebase Authentication | Handles account sign-in and recovery. The client sends a Firebase ID token, which the portfolio API verifies before deriving the account ID. |
| Market API | Fetches Yahoo Finance NSE stock quotes and history, and MFapi.in scheme search and NAV history. Normalizes data and caches responses. |
| Portfolio API | Validates requests, resolves reference prices, enforces portfolio rules, reserves stock orders, and executes fund and bill orders. |
| Stock worker | Claims pending orders in PostgreSQL, calls the broker, and settles each accepted fill. |
| Mock broker | Validates a stock buy or sell request and returns a deterministic simulated fill over HTTP. The portfolio API owns cash, holdings, and persistence. |
| Supabase PostgreSQL | Stores account portfolios, holdings, and order history in the private `digit` schema. |

## Request and order flow

1. The browser requests research data from `/api/market/...`. For portfolio reads and order writes, it sends a Firebase ID token to `/api/portfolio`.
2. The portfolio API verifies the token, checks the mode and order input, and compares the reviewed price with the applicable reference price. The request ID identifies a retry of the same order.
3. A short transaction locks the portfolio and checks available cash or shares after existing reservations. A stock submission writes a pending order at the reviewed price and returns HTTP 202 with its ID. Pending buys reserve cash and pending sells reserve shares. The pending rows themselves record the reservations. Funds and Treasury bills settle synchronously.
4. The [stock worker](server/api/stock-worker.mjs) claims one pending row using a 30-second lease and calls the broker outside the transaction. On confirmation it locks the portfolio, checks lease ownership, and commits cash, holdings, fill ID and filled status together. A definitive broker rejection marks the order failed and releases its reservation.
5. An ambiguous response keeps the order pending. After lease expiry any worker can replay the same broker reference. The lease token prevents a superseded worker from applying its response. The signed-in frontend polls while orders are pending.

## Storage and pricing

- `digit.portfolios` tracks virtual cash and is unique per Firebase user and data mode.
- `digit.holdings` tracks quantities and cost basis per portfolio and instrument.
- `digit.orders` records executions, prices, amounts, timestamps, and request IDs.
- Cash and totals use integer paise. Fund quantities support fractional units through integer scaling.
- Treasury bill prices are defined in `src/domain/paperAssets.js` from a dated RBI auction release. Eligible maturity redemptions use face value.
- Local storage holds browser preferences. IndexedDB keeps historical local portfolio data readable. New orders require an authenticated backend request.

## Runtime and deployment

| Environment | API and broker setup |
| --- | --- |
| Local | `npm start` runs the Vite frontend and API middleware. `npm run broker` starts the separate mock broker on `127.0.0.1:3100`, where it accepts `POST /orders`. Run `npm run worker` alongside both. |
| Vercel | Vite builds static assets into `dist/`. The files under `api/` expose market data, portfolios, and the hosted mock broker. Run a persistent Node worker separately and configure its broker origin and path as described in the README. |

Keep `DIGIT_DATABASE_URL` and `DIGIT_FIREBASE_PROJECT_ID` in the server environment for the applicable deployment. TLS certificate verification is enabled for PostgreSQL. `DIGIT_MOCK_BROKER_URL` can point to a separate broker service. On a protected Vercel deployment, the server can use `VERCEL_AUTOMATION_BYPASS_SECRET` for the hosted broker request when needed. See [local setup](README.md) and the [environment template](.env.example).

## Microservices and Docker option

**Status: Discussed.** Digit currently deploys the frontend and API functions together on Vercel. The mock broker already runs as a separate process during local development.

We could deploy **Market Data**, **Portfolio and Orders**, and **Mock Broker** independently while keeping their code in the same repository. Market Data would own quote fetching and caching, Portfolio and Orders would own the trading tables in Supabase PostgreSQL, and the broker would return simulated stock fills over HTTP.

- **Docker Compose for local development.** Each service could run in its own container and use Compose service names to reach the others over HTTP. Supabase would still host PostgreSQL, and Firebase would still handle authentication.
- **Separate Vercel projects for hosted deployments.** Each service could run as a Vercel Function in its own project, with Vercel managing the runtime. Docker is optional. Independent deployment and clear API boundaries define the service split.

The smallest first step would be to deploy the mock broker independently and point `DIGIT_MOCK_BROKER_URL` at it.

## Verification

`npm test` runs the portfolio integration suite using disposable PostgreSQL storage, test-signed identity tokens, and a local mock broker. It covers authentication, order retries, broker failure, insufficient cash, stock and fund quantity limits, and Treasury bill maturity. Deployment verification is separate. Sign in to the deployed app, place a paper stock order, and confirm it appears in order history.

## Decision log

| Date | Decision |
| --- | --- |
| 2026-12-15 | Use Firebase for identity and Supabase PostgreSQL for the trading ledger. This supports account-based portfolios and atomic paper-order updates. |
| 2026-12-15 | Use an HTTP mock broker for stock fills. Run it as a standalone process locally and expose it as a Vercel Function on hosted deployments. |
| 2026-12-17 | Discussed independent service deployments, with Docker Compose as an option for local development and separate Vercel projects as a hosted option. |
| 2026-12-17 | Queue stock orders in PostgreSQL and settle them with a leased worker at the reviewed price. |

Update the affected sections when an implementation decision is agreed. Record the date, rationale, and relevant trade-offs here.
