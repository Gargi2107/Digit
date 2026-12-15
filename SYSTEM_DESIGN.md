# Digit system design tracker

Last updated: 2026-12-15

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
| Database transactions and atomicity | Completed | The Portfolio API commits cash, holdings, and order history together in PostgreSQL. | Integration tests cover successful orders and rejected orders that leave the portfolio unchanged. |
| Concurrency and row locking | In progress | The API locks the portfolio row with `SELECT … FOR UPDATE` before checking balances and applying the trade. | The lock is implemented. A test with two simultaneous orders competing for the same cash is still pending. |
| Idempotency and retries | Completed | A request ID and a database uniqueness constraint prevent repeat submissions from recording the same trade twice. | Integration tests verify that replaying the same request records one order and changing the payload for a used request ID is rejected. |
| Service boundaries | Completed | The Market API serves prices, the Portfolio API owns the ledger, and a separate HTTP mock broker confirms stock fills. | The automated suite exercises the HTTP broker call. The user also confirmed a successful order on the Vercel preview. |
| Failure handling and timeouts | Completed | The broker call has a timeout. A failed confirmation rolls back the database transaction and leaves the order available to retry. | The broker-unavailable test checks that cash and holdings stay unchanged, then verifies a successful retry. A dedicated timeout test is still open. |
| Caching and price freshness | Completed | The Market API caches provider responses in process. The Portfolio API checks quote eligibility and verifies the reviewed price before accepting an order. | Cache behavior is present in code. Dedicated cache expiry, stale-data, and changed-price tests are still open. |
| Authentication and portfolio isolation | Completed | Firebase authenticates requests. The verified user ID and the selected data mode identify the portfolio. | The suite rejects unsigned orders and checks that two sessions for one user see the same portfolio while another user cannot read it. |
| Asynchronous order processing | Discussed | We discussed using `pending`, `filled`, and `failed` states to move the broker call outside the database transaction. The current order flow is synchronous. | Decide how to reserve cash or holdings, reconcile a broker fill after a failure, and make state transitions safe to retry. |

## Decision log

| Date | Decision or discussion |
| --- | --- |
| 2026-12-15 | Use the stock order journey as the first system design example. Focus on what happens when two requests arrive together, the broker times out, or the client retries after losing the response. |
| 2026-12-15 | Discussed asynchronous order states as a possible follow-up. The design remains open. |

Update a row when its status changes. Record the implementation scope and evidence used to verify it. Put agreed product changes in the PRD and agreed technical changes in the architecture document as well.
