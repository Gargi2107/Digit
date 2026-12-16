# Digit system design tracker

Last updated: 2026-12-16

The [architecture document](ARCHITECTURE.md) describes how Digit works today. This tracker records the system design concepts we discuss, what has shipped in the code, and what still needs verification or a decision.

## Status definitions

| Status | Meaning |
| --- | --- |
| Discussed | We considered the idea. Its design and implementation are open. |
| Planned | We agreed on the approach and scope. Implementation is pending. |
| In progress | Implementation or the agreed verification is underway. |
| Completed | The current scope is implemented and has the verification listed in the tracker. |

## Concept tracker

| Concept | Status | Current implementation or discussion | Verification or open question |
| --- | --- | --- | --- |
| Database transactions and atomicity | Completed | The Portfolio API commits cash, holdings, and order history together in PostgreSQL. | The [successful order](tests/portfolio.test.mjs#L103) checks all three values. The [insufficient cash](tests/portfolio.test.mjs#L95) and [broker failure](tests/portfolio.test.mjs#L116) tests check that a rejected order leaves the portfolio unchanged. |
| Concurrency and row locking | In progress | The API locks the portfolio row with `SELECT … FOR UPDATE` before checking balances and applying the trade. | The [sequential balance check](tests/portfolio.test.mjs#L95) covers insufficient cash. A dedicated test submitting two orders at the same time against the same balance is pending. |
| Idempotency and retries | Completed | A request ID and a database uniqueness constraint prevent repeat submissions from recording the same trade twice. | The [retry test](tests/portfolio.test.mjs#L103) sends the same two-share buy twice with the same request ID. It checks one order, two shares, one cash deduction, and one broker call. It also rejects a changed quantity under that request ID. |
| Service boundaries | Completed | The Market API serves prices, the Portfolio API owns the ledger, and a separate HTTP mock broker confirms stock fills. | The [broker health test](tests/portfolio.test.mjs#L81) checks the HTTP service. The [stock order test](tests/portfolio.test.mjs#L103) asserts that the Portfolio API forwards a broker call. The user also confirmed a successful order on the Vercel preview. |
| Failure handling and timeouts | Completed | The broker call has a timeout. A failed confirmation rolls back the database transaction and leaves the order available to retry. | The [broker failure test](tests/portfolio.test.mjs#L116) simulates an unavailable broker, checks that the portfolio stays unchanged, and verifies a successful retry. A dedicated test that triggers the timeout itself is pending. |
| Caching and price freshness | Completed | The Market API caches provider responses in process. The Portfolio API checks quote eligibility and verifies the reviewed price before accepting an order. | The [fund order test](tests/portfolio.test.mjs#L138) exercises an order with a valid published NAV. Dedicated cache expiry, stale-data, and changed-price tests are pending. |
| Authentication and portfolio isolation | Completed | Firebase authenticates requests. The verified user ID and the selected data mode identify the portfolio. | The [authentication test](tests/portfolio.test.mjs#L89) rejects requests without an identity. The [portfolio isolation checks](tests/portfolio.test.mjs#L103) verify access across two sessions for one user and separation across users and modes. |
| Asynchronous order processing | Discussed | We discussed using `pending`, `filled`, and `failed` states to move the broker call outside the database transaction. The current order flow is synchronous. | Test coverage is pending a design for reserving cash or holdings, reconciling broker fills, and retrying state transitions. |

## Running the tests

From the Digit folder, run `npm test`. The suite starts its own local mock broker and uses temporary PostgreSQL storage and test-signed tokens.

A page reload fetches the saved portfolio and verifies persistence. To verify idempotency, the retry test submits the same order again with the same request ID and checks that only one trade is applied.

## Decision log

| Date | Decision or discussion |
| --- | --- |
| 2026-12-15 | Use the stock order journey as the first system design example. Focus on what happens when two requests arrive together, the broker times out, or the client retries after losing the response. |
| 2026-12-15 | Discussed asynchronous order states as a possible follow-up. The design remains open. |

Update a row when its status changes. Record the implementation scope and evidence used to verify it. Record agreed technical changes in the architecture document as well.
