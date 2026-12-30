# Glossary

**Evidence pack.** What a page and its data showed at one time, with the record's fingerprint and
the outside clock's signature. Shown at `/evidence/<id>` and returned by `get_evidence`.

**Record (statement).** The exact text that is fingerprinted and signed. It is kept in
`shop_captures` and never changed.

**Fingerprint.** The SHA-256 of a text. One changed character gives a different fingerprint.

**Seal.** To have DigiCert sign a record's fingerprint with the time (RFC 3161) and keep it.

**Match.** How the two views of one topic compare: same, different, only on the page, only in the
data, neither, or unclear. Unclear means we could not compare them safely.

**Evidence subscription.** The 299 USD a month plan, kept in `evidence_plans`. Active ones, with
internal accounts left out, are the North Star.

**Agent.** Software that can call product tools. Legibility offers REST
and MCP. Paid x402 use requires separate configuration and verification.

**Price band.** A reported range with `low`, `high`, `currency`, `as_of`
and `n_sources`. One reported price sets both ends. Two methods on one
page can contribute to the count. A band cannot establish a current offer.

**Billable.** A keyed call that returns a product with confidence at least
0.7 consumes one trusted read, including a cache hit. A comparison uses one
read if any item qualifies. A null or weaker result uses no monthly
allowance. Minute limits and the free processing cost limit still apply.

**Cache (product_cache).** A typed product observation keyed by a normalised
URL or GTIN. A hit can reuse a priced observation for less than one hour and
an unpriced one for up to seven days.
It preserves the observation time, per-field scores, identity and calibration
label. A URL product cites the observed destination on a cache hit. A
barcode can omit the page. Refresh happens on demand. See [checking a product observation](./legibility-operations.md#check-a-product-observation).

**Calibration.** The worker uses an isotonic calibration map fitted to
labelled outcomes. `calibration_version` identifies the fit. Measure
correctness on independently labelled examples for each field and market.
The archived match metric does not establish current price accuracy.

**Confidence.** An overall score from 0 to 1 and separate field scores.
A 0.7 overall score meets the trust threshold. Even a score of 1 can
accompany a wrong or expired price. Verify offer terms before ordering.

**GTIN.** Global Trade Item Number. The 8/12/13/14-digit barcode.
Legibility's `read_product` accepts `gtin` instead of `url`.

**MCP.** Model Context Protocol. A discovery and call protocol for
LLM-driven agents. Legibility exposes `dispute_check`, `get_evidence`,
`read_product`, `resolve_product` and `can_buy` over MCP at `/api/mcp`.

**legibility_id.** An opaque reference for an exact committed URL or
barcode cache key. It survives ordinary expiry in a private identity map.
A different variant or link can have a different ID. A name search may
return none. Use the read's `request_id` to report a specific observation.

**lgk\_ key.** Customer API key with `lgk_` prefix. sha256-hashed at
rest, shown ONCE at creation.

**Resolve vs read.** `read_product` takes a precise reference (URL or
GTIN) and returns synchronously. `resolve_product` takes a fuzzy `{ name }`
and ALSO returns synchronously: it resolves the canonical product in the same
call. There is no async job, no `res_` id, and no `GET /v1/resolutions/{id}`.
That async model was never built. Name resolution uses Exa and works whenever
Exa has credits.

**Typed product.** Selected product fields normalised by the worker.
The response envelope adds provenance, confidence and processing cost.
See the [exact shape](../src/lib/api/worker-result.ts).

**Stamped cost.** A `cost_usd` processing estimate for Legibility.
Plan prices and allowance usage determine the customer's charge.

**Trusted read (the North Star until 29 December 2026, now parked).** A returned product at the confidence
threshold or higher on a recognised REST product route or MCP, with a valid
calibration label. The weekly measure counts distinct external keys with
at least one such HTTP 200 event belonging to the key's owner. Exclude
accounts and keys marked internal. A dedicated testbench endpoint is
ineligible. A real key running a docs example against a production API
route can count. Mark fixtures before sending traffic.

**Channel label.** Where an account came from, as one short label:
`internal`, `introduction`, `invitation`, `directory:<name>`,
`utm:<source>`, `referrer:<host>` or `direct`
(`account_acquisition_source()`).

**Internal list.** The accounts (and their keys) left out of the North Star and the API measures:
Krish's own, the growth engine, CI, demos, smoke tests and the like belong on
it. Kept by an admin on `/dashboard/metrics` (`internal_accounts`,
`internal_keys`).

**Invitation id.** The growth engine's id for one invitation, carried in a
link's `utm_content` as `legibility:...` and kept with the touch, so a
builder can be traced to the invitation that brought them.

**Opaque id.** An id in the growth export: an HMAC of the database id under
`EXPORT_ID_KEY`, with a prefix (`acct_`, `key_`, `read_`, `evt_`, `sess_`).
Stable across exports, and never the database id itself.

**Trial.** A 30-day free trial an admin grants to one account, once: a
number of trusted reads (default 5,000) and its own cost fuse, no card,
nothing charged, then the Free plan (`trial_grants`).

**x402.** HTTP payment protocol. Parked since 29 December 2026. Base Sepolia is a test network.
Confirm whether payments are enabled before quoting availability.
`x402_pending` holds a dispatch awaiting confirmation. A definitive
outcome belongs in `x402_settlements`. See the [recovery procedure](./legibility-operations.md)
for a missing reply.

---

Reviewed locally on 30 December 2026.
