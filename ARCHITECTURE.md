# Digit architecture

Last updated: 2026-12-15  
Companion document: [Product requirements](PRD.md)

## Components

| Component | Responsibility |
| --- | --- |
| React and Vite frontend | Renders research, account, order review, and portfolio screens. Sends authenticated portfolio requests and stores watchlist and mode preferences locally. |
| Firebase Authentication | Handles account sign-in and recovery. The client sends a Firebase ID token, which the portfolio API verifies before deriving the account ID. |
| Market API | Fetches Yahoo Finance NSE stock quotes and history, and MFapi.in scheme search and NAV history. Normalizes data and caches responses. |
| Portfolio API | Validates requests, resolves reference prices, enforces portfolio rules, calls the stock mock broker, and persists paper orders. |
| Mock broker | Validates a stock buy or sell request and returns a deterministic simulated fill over HTTP. The portfolio API owns cash, holdings, and persistence. |
| Supabase PostgreSQL | Stores account portfolios, holdings, and order history in the private `digit` schema. |

## Request and order flow

1. The browser requests research data from `/api/market/...`. For portfolio reads and order writes, it sends a Firebase ID token to `/api/portfolio`.
2. The portfolio API verifies the token, checks the mode and order input, and compares the reviewed price with the applicable reference price. The request ID identifies a retry of the same order.
3. PostgreSQL locks the portfolio row while the server verifies available cash or holdings and calculates the trade. For a stock order, the server requests an HTTP fill from the mock broker and validates its response. Fund and Treasury bill simulations execute in the portfolio service.
4. The portfolio API commits the cash, holding, and order updates together, then returns success. It rolls back when the broker cannot confirm a fill.

The stock broker call currently runs inside the database transaction. This keeps the flow synchronous but holds the portfolio lock while waiting for HTTP. The mock broker's fill is deterministic for an order reference. PostgreSQL's unique request constraint and the API's retry check prevent multiple ledger writes.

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
| Local | `npm start` runs the Vite frontend and API middleware. `npm run broker` starts the separate mock broker on `127.0.0.1:3100`, where it accepts `POST /orders`. |
| Vercel | Vite builds static assets into `dist/`. The files under `api/` expose market data, portfolios, and the hosted mock broker. The portfolio function calls `POST /api/mock-broker` on its deployment by default. |

Keep `DIGIT_DATABASE_URL` and `DIGIT_FIREBASE_PROJECT_ID` in the server environment for the applicable deployment. TLS certificate verification is enabled for PostgreSQL. `DIGIT_MOCK_BROKER_URL` can point to a separate broker service. On a protected Vercel deployment, the server can use `VERCEL_AUTOMATION_BYPASS_SECRET` for the hosted broker request when needed. See [local setup](README.md) and the [environment template](.env.example).

## Verification

`npm test` runs the portfolio integration suite using disposable PostgreSQL storage, test-signed identity tokens, and a local mock broker. It covers authentication, order retries, broker failure, insufficient cash, stock and fund quantity limits, and Treasury bill maturity. Deployment verification is separate. Sign in to the deployed app, place a paper stock order, and confirm it appears in order history.

## Decision log

| Date | Decision |
| --- | --- |
| 2026-12-15 | Use Firebase for identity and Supabase PostgreSQL for the trading ledger. This supports account-based portfolios and atomic paper-order updates. |
| 2026-12-15 | Use an HTTP mock broker for stock fills. Run it as a standalone process locally and expose it as a Vercel Function on hosted deployments. |

Update the affected sections when an implementation decision is agreed. Record the date, rationale, and relevant trade-offs here. Update the PRD when the decision changes product behavior or scope.
