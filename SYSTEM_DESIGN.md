# Digit system design tracker

Last updated: 2026-12-17

The [architecture document](ARCHITECTURE.md) describes how Digit works today. This tracker records the system design concepts we discuss, what has shipped in the code, and what still needs verification or a decision.

## Status definitions

| Status | Meaning |
| --- | --- |
| Anticipated | We identified a situation Digit could face. Its impact, priority, and response still need evaluation. |
| Discussed | We considered the idea. Its design and implementation are open. |
| Planned | We agreed on the approach and scope. Implementation is pending. |
| In progress | Implementation or the agreed verification is underway. |
| Completed | The current scope is implemented and has the verification listed in the tracker. |

## Concept tracker

| Concept | Status | Current implementation or discussion | Verification or open question |
| --- | --- | --- | --- |
| Database transactions and atomicity | Completed | Acceptance records the stock reservation. Settlement commits cash, holdings and final order state together. | The [stock retry test](tests/portfolio.test.mjs#L115) checks cash, shares and one execution. |
| Concurrency and row locking | Completed | [Acceptance](server/api/portfolio-api.mjs) and [settlement](server/api/stock-worker.mjs) lock the portfolio during their database writes. | The [competing buys test](tests/portfolio.test.mjs#L231) reads the pending portfolio and rejects overspending while the broker is paused. |
| Idempotency and retries | Completed | A request ID and a database uniqueness constraint prevent repeat submissions from recording the same trade twice. | The [retry test](tests/portfolio.test.mjs#L115) sends the same two-share buy twice with the same request ID. It checks one order, two shares, one cash deduction, and one broker call. It also rejects a changed quantity under that request ID. |
| Service boundaries | Completed | The API accepts stock orders, a worker handles delivery, and the HTTP broker confirms fills. | The [broker health test](tests/portfolio.test.mjs#L93) and [stock order test](tests/portfolio.test.mjs#L115) exercise the local broker. Hosted worker verification is pending. |
| Failure handling and timeouts | Completed | Ambiguous failures keep reservations pending for another delivery. A definitive rejection releases the reservation. | Tests exercise a [lost confirmation](tests/portfolio.test.mjs#L138) and [rejected sell](tests/portfolio.test.mjs#L160). A wall-clock timeout test remains open. |
| Caching and price freshness | Completed | The Market API caches provider responses in process. The Portfolio API checks quote eligibility and verifies the reviewed price before accepting an order. | The [fund order test](tests/portfolio.test.mjs#L201) exercises an order with a valid published NAV. Dedicated cache expiry, stale-data, and changed-price tests are pending. |
| Authentication and portfolio isolation | Completed | Firebase authenticates requests. The verified user ID and the selected data mode identify the portfolio. | The [authentication test](tests/portfolio.test.mjs#L101) rejects requests without an identity. The [portfolio isolation checks](tests/portfolio.test.mjs#L115) verify access across two sessions for one user and separation across users and modes. |
| Asynchronous order processing | Completed | [Stock order acceptance](server/api/portfolio-api.mjs) returns a durable pending order. The [worker](server/api/stock-worker.mjs) settles it or records rejection. | [Lease recovery](tests/portfolio.test.mjs#L170) checks a late worker response after takeover. Hosted rollout remains pending. |

## Anticipated problems

Each status applies to the scenario named in its row. The last column links existing coverage or identifies the next check.

| Problem | Status | Current implementation or discussion | Verification or open question |
| --- | --- | --- | --- |
| Portfolio lock contention under load | Discussed | The [worker](server/api/stock-worker.mjs) contacts the broker outside the portfolio transaction. Acceptance and settlement still lock the portfolio for ledger writes. | The [competing buys test](tests/portfolio.test.mjs#L230) covers two requests against one balance. Measure acceptance latency, lock waits and time to fill under sustained traffic. |
| Database connection exhaustion | Discussed | Each [Portfolio API pool](server/api/portfolio-api.mjs#L173) allows five connections and waits up to five seconds for a connection. API instances and workers share the database connection budget. | Measure checkout waits and timeouts across multiple instances. Maximum sustainable concurrency is unknown. |
| Lost broker confirmation | Completed | The [worker](server/api/stock-worker.mjs) keeps the reservation and resends the same broker reference after the lease expires. | The [lost response test](tests/portfolio.test.mjs#L138) drops a fill confirmation and verifies that replay settles the sell once. |
| Lost submission response in the browser | Discussed | The [Portfolio API](server/api/portfolio-api.mjs) returns the existing order when the same request ID is retried. | The [API retry test](tests/portfolio.test.mjs#L115) covers replay. A browser test that disconnects after acceptance and reloads order history remains open. |
| Reservations and worker recovery | Completed | Pending orders reserve cash or shares. After lease expiry, a replacement worker can settle the order. | Tests cover [competing buys](tests/portfolio.test.mjs#L230), [release after rejection](tests/portfolio.test.mjs#L160), and [a late response after worker takeover](tests/portfolio.test.mjs#L170). |
| Backlog after a prolonged worker outage | Anticipated | Pending orders retain reservations until a worker resumes processing. | Stop processing while orders accumulate, then measure how long the oldest order waits and how quickly the queue drains. |
| Provider quotas and traffic bursts | Discussed | The [Market API](server/api/market-api.mjs) shares in-flight requests for a quote and caps distinct concurrent lookups at 40 per process. | Simulate provider rate limits and bursts across instances. Measure upstream calls, rejected lookups and recovery time. |
| Stale or malformed market data | Discussed | The [market adapter](server/api/market-api.mjs) validates provider data, and the [Portfolio API](server/api/portfolio-api.mjs) checks quote eligibility and the reviewed price. | The [fund test](tests/portfolio.test.mjs#L200) uses a valid NAV. Exercise expired quotes, missing prices, stale NAVs and changed prices before marking these cases verified. |
| Unbounded order history | Anticipated | As trades accumulate, reading a [portfolio](server/api/portfolio-api.mjs) and rendering its [order history](src/pages/PortfolioPage.jsx) can dominate dashboard latency. | Seed a large account and measure query time, response size, and render time. If paging is needed, verify consecutive pages stay consistent when a new order arrives. |
| Accounting drift over many trades | Anticipated | Repeated partial sales, fractional fund units, and rounding can expose discrepancies between the [ledger calculations](src/domain/ledger.js) and stored balances. | Replay a long sequence of buys and partial sales from opening cash. Reconcile cash, remaining units, cost basis, and realised profit against independently calculated totals. |
| Fair access during overload | Anticipated | Repeated refreshes or order retries from one client can consume [market](server/api/market-api.mjs) or [portfolio](server/api/portfolio-api.mjs) capacity that other users need. | Generate a burst from one account while another reads and submits an order. Measure latency and rejection rates to decide where request limits or backoff are needed. |
| Diagnosing failures across services | Anticipated | A failed stock confirmation passes through the [portfolio endpoint](api/portfolio.js), [broker endpoint](api/mock-broker.js), and database. The UI alone cannot identify the failing step. | Trigger a broker timeout and a database connection failure separately. Check whether an operator can trace each request, identify the dependency, and measure its latency without logging credentials. |
| Deployment compatibility and environment isolation | Anticipated | An independently deployed broker could change its fill format before the API updates. A preview can also receive an incorrect broker URL or database configuration. See [runtime and deployment](ARCHITECTURE.md#runtime-and-deployment). | Exercise old and new broker responses against the API. Run a preview smoke test against isolated storage and verify which environment receives the simulated order. |
| Schema changes during rollout | Anticipated | Old and new Portfolio API instances may overlap while a [ledger migration](supabase/migrations/20261214000100_digit_portfolios.sql) changes tables or constraints. | Rehearse the next migration on a populated disposable database. Verify reads and order writes with both API versions and check how long writes are blocked. |
| Ledger recovery after data loss | Anticipated | A database outage or accidental data loss could leave cash, holdings, and orders unavailable beyond a normal request retry. See [storage and pricing](ARCHITECTURE.md#storage-and-pricing). | Agree on acceptable downtime and data loss. Restore a backup to an isolated database, measure recovery time, and reconcile portfolios against their recovered orders. |
| Orders filling out of sequence | Discussed | Two [workers](server/api/stock-worker.mjs) can receive fills in a different order from submission. For a buy and a sell against an existing holding, settlement order can change the cost basis and realised profit. | Decide which event determines accounting order. Reverse the confirmations in a two-worker test and check the remaining cost basis and realised profit. |
| An order stays pending indefinitely | Discussed | Repeated invalid broker responses leave one order pending and its cash or shares reserved, even while the [worker](server/api/stock-worker.mjs) settles other orders. | Decide when to flag the order, what the user sees, and how to verify the broker outcome before releasing funds or shares. Test repeated invalid responses followed by recovery. |
| Broker idempotency after a restart | Discussed | The [mock broker](server/mock-broker/index.mjs) derives the fill ID from the order reference. A broker that records executions would need to recognise an earlier fill after restarting. | Record a fill, drop its reply, restart the broker, and replay the request. Verify one broker execution, the original receipt, and rejection of a changed payload under the same reference. |
| Cancellation racing with a fill | Discussed | If Digit adds cancellation, the user could cancel after the worker sends the order but before the broker confirms it. Releasing the reservation then could make the same cash or shares available twice. | Decide when local cancellation is final and when the broker must confirm it. Test both arrival orders and verify one final status and the correct balance. |

Move an entry to **Discussed** when the team evaluates possible responses. Record an agreed scope under **Planned** and link the implementation and verification evidence as work progresses.

## Running the tests

From the Digit folder, run `npm test`. The suite starts its own local mock broker and uses temporary PostgreSQL storage and test-signed tokens.

To include the competing buys test, set `DIGIT_TEST_POSTGRES_URL` to a local PostgreSQL connection URL before running the suite. The role needs permission to create a database. The test creates and removes its own database. With the variable unset, this case is skipped because PGlite uses one database session.

A page reload fetches the saved portfolio and verifies persistence. To verify idempotency, the retry test submits the same order again with the same request ID and checks that only one trade is applied.

## Decision log

| Date | Decision or discussion |
| --- | --- |
| 2026-12-15 | Use the stock order journey as the first system design example. Focus on what happens when two requests arrive together, the broker times out, or the client retries after losing the response. |
| 2026-12-15 | Discussed asynchronous order states as a possible follow-up. The design remains open. |
| 2026-12-17 | Implemented asynchronous stock orders with durable reservations, expiring worker leases and idempotent settlement. |

Update a row when its status changes. Record the implementation scope and evidence used to verify it. Record agreed technical changes in the architecture document as well.
