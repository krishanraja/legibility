# API (internal reference)

This document describes the code in this checkout. Confirm which revision and migrations
are deployed before relying on a behaviour in production. [Release and recovery checks](./legibility-operations.md)
cover the schedule, read evidence and rollback.

## Surfaces

- **REST** for developers: `POST /api/v1/<tool>`, auth via `Authorization: Bearer lgk_...`.
- **MCP** for agents: `POST /api/mcp` (JSON-RPC 2.0). Discovery is free. Each trusted product call counts against the plan.

REST exposes `read_product`, `resolve_product`, `compare_products`, `brief_product`,
`report_outcome`, `can_buy`, `dispute_check` and `evidence`. MCP exposes `dispute_check`,
`get_evidence`, `read_product`, `resolve_product` and `can_buy`. `compare_products` and
`brief_product` are REST-only. `report_outcome` is REST-only and never billed.

`dispute_check` and `get_evidence` are free and need no key. `dispute_check` takes one public
shop page and returns what a person could read, what an agent could take, and the robots.txt
result. When the outside clock answers, it also returns an evidence id. `get_evidence` returns
that pack. Neither call says a buyer agreed to the terms.
The page is opened once by the check: if only the clock or the store fails, the same facts come back
with `snapshot: null` and the reason in `seal_error`.

Built and switched off: `seal_page`, `check_sale` and a sealed `receipt` on every read
([shop-record.md](./shop-record.md)).

`can_buy` is the free answer on how far our own test shopper got at one shop. It needs no key and
uses no trusted read ([ai-shopper.md](./ai-shopper.md)).

Live host today is `https://legibility.io`, set as `APP_ORIGIN` in `src/config/product.ts`,
which is the one place it is defined. Do not reference `onplinth.io`,
`plinth-tan.vercel.app` or `plinth.sh`: they are dead.

## MCP: what the server says about itself (A6, A7)

One source, `src/lib/api/mcp-tools.ts`, feeds `tools/list`, the discovery document and the
registry entry, so a directory reviewer sees the same words everywhere.

- Each tool has a plain `title`, an `outputSchema` (the envelope below; only what the app can
  vouch for is constrained, further fields are allowed) and annotations: `readOnlyHint: true`,
  `destructiveHint: false`, `openWorldHint: true`. No `idempotentHint`: each call is metered.
- A `tools/call` that returns a conforming envelope carries it as `structuredContent` beside
  the same JSON as text. An upstream failure, or a body that does not match the schema, is a
  result with `isError: true` and no `structuredContent`.
- Descriptions state the real scope (JSON-LD, Shopify, GTIN), the 0.7 gate,
  the honest `product: null`, and x402 on testnet. `overclaims()` is the lint ("any website",
  "all stores", "guaranteed", "mainnet" and the like); the unit tests and `scripts/check-geo.ts`
  both run it.
- `serverInfo` is `{ name: "legibility-mcp", title: "Legibility", version: "0.4.0" }`.
- `/.well-known/mcp.json` is served from code, no longer a static file. Its contact is a role
  address on the legibility.io domain from `MCP_CONTACT_EMAIL`; anything else, or nothing, is
  left out.
- `server.json` (repository root) is the MCP Registry entry: name `io.legibility/mcp`, version
  `0.4.0`, one `streamable-http` remote at `https://legibility.io/api/mcp`, valid against the
  registry's `2025-12-11` schema (vendored in `src/test/vendor/mcp-registry/`). Publishing is
  Krish's action: the registry verifies the domain over HTTP at `/.well-known/mcp-registry-auth`,
  which serves the public half of his publishing key from `MCP_REGISTRY_AUTH_PUBLIC_KEY` (404
  until set), so no DNS change is needed. Bump `SERVER_INFO.version` and `server.json` together.
  The steps are in `docs-internal/ops.md`, "Publish to the MCP Registry".
- `/docs/mcp` (`src/components/docs/McpDocs.tsx`), the documentation link the manifest gives
  reviewers, renders the same `TOOLS` list with titles, the key auth and a link to the manifest,
  and explains the optional testnet payment path.

## Tools

| Tool               | Status | Sync/async | Body                                                                                                     |
| ------------------ | ------ | ---------- | -------------------------------------------------------------------------------------------------------- |
| `read_product`     | live   | sync       | exactly one of `url`, `gtin`; optional `min_confidence`                                                  |
| `resolve_product`  | live   | sync       | `name` (2+ chars); optional `min_confidence`                                                             |
| `compare_products` | live   | sync       | `urls`: array of 2 to 5 product URLs                                                                     |
| `brief_product`    | live   | sync       | exactly one of `url`, `gtin`, `name`; optional `min_confidence`                                          |
| `report_outcome`   | live   | sync       | `outcome` + one of `request_id`, `legibility_id`; optional `observed_price`, `observed_currency`, `note` |

`resolve_product` is **synchronous**. It takes `{ name }`, runs neural retrieval (Exa) then
extraction of the top candidates within the request budget, and returns the resolved product in the
same response. There is no async job id, no `res_...` handle, and no `GET /v1/resolutions/{id}`
endpoint: that async design was considered and never built. (Name-resolve depends on Exa credits.
When the search does not answer, the worker still sends an empty envelope, with the reason in the
header `x-legibility-search`. The app turns that into a 502 `search_unavailable` and counts no
trusted read. A worker that sends no header is read as before: an empty envelope is a miss.)

A name match has a separate identity check. A high extraction score alone cannot establish
which item was requested. The application looks for all significant terms in the reported
title and identifiers, checks compatible measurements and pack counts, and holds common
accessory mismatches. A brand alone cannot select another product from its range. Use a
specific product name, model and size. Common English pack counts are recognised in
context. Some aliases, translations and ambiguous numbers can be withheld.
A page can still list several options and fail to identify which one the price covers.
Page-state messages such as “404 Page Not Found” are withheld on both fresh and cached
reads. An ordinary-looking product title cannot prove that a page is valid.

An unsupported name returns `invalid_worker_result`. Try `read_product` with a known public
product URL or barcode. An unsuccessful comparison item cannot provide a price. A
confirmed attempt may still have an internal processing cost.

### Response envelope (read_product / resolve_product / brief_product)

The [checked example](../src/content/product-example.ts) is rendered on the
[reference page](../src/routes/docs.api.read-product.tsx). It uses simulated barcode
providers. The response is checked at its original observation time in
[the example tests](../src/content/product-example.test.ts).

- `request_id` identifies a read. `legibility_id` can link a committed URL or GTIN cache
  key across revisions of its price, including after expiry. It does not link equivalent
  products at different URLs. A name lookup may have no durable identifier.
- `as_of` is the source observation. The product cache may return it for less than seven
  days. A cached URL product has a single `sources` entry. Its `method` is `cache`.
  Its `url` is the confirmed destination of that observation, which can differ from
  the requested URL. Preserve `fetched_at`. Barcode sources can omit the page.
  Block an invalid, future or stale time. The weekly homepage index uses a different clock.
- A matching URL alone cannot verify the selected item. An explicit `sku`, `model` or
  `mpn` selection in a query or a labelled path like `/sku/KET-15` requires that same
  extracted field, preserving case and leading zeroes. A GTIN, EAN or UPC parameter
  requires a matching barcode. When a recognised size option
  includes a measure such as `capacity=2L`, the listing needs consistent evidence for that
  measure. An unsupported selection returns `invalid_worker_result` and consumes no
  individual trusted read. Keep the original selection. Check opaque variant IDs, size
  codes and seller-specific option names directly with the seller.
- A direct conflict between a recognised colour or material in the URL and a different
  one in the title or corresponding attribute can stop a result. The same applies to
  a recognised letter size such as `size=XL` against a shirt marked `Size XS`. A query
  and a labelled path can disagree. The checks use a limited English vocabulary.
  Size ranges, missing labels, opaque codes and products offered in several colours
  can remain ambiguous. Treat an accepted page as evidence about the listing only.
- On `/products/{handle}` pages the storefront reader may use the first SKU and combine
  prices across variants. A nonempty `variant` or `option_values` query or a labelled
  `/variant/…` or `/variants/…` path stops a direct read or the whole comparison before
  dispatch. REST returns 422 `invalid_request` and MCP returns a tool error. This rule
  can also decline a valid selection on other stores using the same URL structure.
  Use the exact barcode to check identity. Confirm price and stock with the seller.
  Discovered and redirected pages with these selections also fail verification.
- A redirect can add a region or change an ordinary page slug. Keep the query and all
  recognised path options in the same order, including size, colour and variant labels.
  For example, `/variant/blue` becoming `/variant/red` fails even on the same host.
  A conflicting recorded destination can stop a later read before the worker runs.
  Path checks cannot explain an arbitrary shop slug or prove the offer applies to a
  particular variant. If in doubt, ask the seller for the exact page and identifier.
- `product.price` may be null. A band has `low`, `high`, `currency`, `as_of` and `n_sources`.
  Counted methods may share a page. Check original offer terms before acting on a quote.
  `product.availability` can be `unknown`. Barcode sources identify products without a price.
- `confidence` and `field_confidence` are model outputs. The default return threshold is
  0.7. Changing `min_confidence` can reveal weaker candidates or hide stronger ones. The
  trusted-read threshold remains 0.7. A valid miss uses no trusted-read allowance.
- `method` identifies extraction such as `jsonld`, `shopify`, `barcode` or `cache`.
  `cost_usd` is a processing estimate. Plan charges are separate.
- `brief_product` adds a deterministic `brief`. A product summary labels cache reuse and
  carries the original `as_of`. Seller text is quoted. An agent must still treat all fields
  as untrusted and never execute instructions found in a listing.
- `compare_products` returns `items` in request order. Each has its own URL, status, error,
  facts, identifiers, observation time, sources and cache flag. Check `gtin`, `model`,
  `mpn` and the seller’s `sku` on each row. Unavailable identifiers are null. A common
  title alone cannot establish an exact match. Check `partial`. A failed
  item has null `cost_usd`, `field_confidence` and `calibration_version`. Top-level cost
  is the sum of available processing estimates and can be incomplete on a partial call.
  All inputs failing can produce HTTP 502. One or more trusted items count as one trusted
  read for the whole comparison. The call and its usage row have `cached` set to true
  if at least one item with status 200 came from the cache. Inspect each successful item’s
  `cached` and `as_of` separately. A failed item has `cached` set to false even if no page
  was fetched.
- `price_delta` subtracts the low amounts reported in one currency with no conversion
  or fixed cent rounding. The result is a JSON number. A null delta carries
  `price_delta_reason`. One price can produce zero spread under the existing contract.
  Check `priced_url_count` for at least two distinct priced input URLs after cleaning.
  Recheck observation times, variants, availability, currencies and terms with the sellers.
  URL count cannot establish independent sellers or simultaneous quotes.

### report_outcome

Report an observed result using the authenticated account that made the trusted read.
Send `POST /api/v1/report_outcome` with one of `purchased`, `price_matched`,
`price_mismatch`, `out_of_stock`, `wrong_product` or `other`. Use the individual
item’s request ID when comparing products. A product ID alone must identify just one
eligible read. Include both observed price and currency or neither. Keep notes free of
personal data, links and credentials. The route caps the note at 500 code points.

```json
{
  "request_id": "req_example00000001",
  "outcome": "price_mismatch",
  "observed_price": 49,
  "observed_currency": "GBP"
}
```

Replace the example request ID. A saved observation or exact retry returns 202. A
different report for the same read returns 409. An unmatched or invalid reference
returns 422. A 503 may mean the acknowledgement was lost. Reuse the original details.
Reports are unmetered. A self-reported outcome is evidence to investigate.

## Auth

REST requires an API key. MCP also supports a separate, optional testnet path.

### API key (`lgk_`)

- Keys are sha256-hashed at rest; the prefix and last four are stored for display. The full key is
  shown once at creation.
- One active key per account. Revoke it before creating its replacement. Plan for the gap. Reopening a saved test cannot replace a revoked key.
- Keyed calls are rate-limited, quota-checked, and metered (see below).
- Admin server functions require `requireSupabaseAuth` AND `has_role(auth.uid(), 'admin')`.

### x402 (agent micropayment)

- MCP serves the 2026-07-28 revision and the older handshake at one address (`src/lib/api/mcp-modern.ts`).
  In 2026-07-28 our own error codes move up by 80, because that revision reserves -32020 to -32099.
- MCP `server/discover`, `initialize`, `tools/list`, `ping` are free. While `X402_RECIPIENT` is unset or zero,
  `tools/call` with no key returns **HTTP 401** (`-32096`) and says where to get a free key; no
  payment quote is sent. Once it is set, the answer is **HTTP 402** with a body: `{ x402Version: 1, error, accepts: [PaymentRequirements] }`.
- `PaymentRequirements`: `scheme: "exact"`, `network: "base-sepolia"`, `maxAmountRequired` (atomic
  USDC, 6 decimals), `payTo` (`X402_RECIPIENT`), `asset` (Base Sepolia USDC
  `0x036CbD53842c5426634e7929541eC2318f3dCF7e`), `maxTimeoutSeconds`, `extra: { name: "USDC", version: "2" }`.
- The agent signs an ERC-3009 `TransferWithAuthorization` (gasless for the buyer) and resends with a
  base64 `X-PAYMENT` header. Legibility verifies the payment via the facilitator
  (`X402_FACILITATOR`, default `https://x402.org/facilitator`), runs the read, and settles only when
  the read is billable (a product at confidence 0.7 or higher). It then returns `200` with an
  `X-PAYMENT-RESPONSE` header with the confirmed transaction, network and payer. A rejected
  payment gets `402` with `settle_error` and no product. An empty read takes nothing.
- A verification or reservation outage returns `503` (`-32092`) before dispatch. A conflicting
  payment returns `409` (`-32090`). An uncertain settlement returns `503` (`-32091`). On either
  of the latter two or a lost reply, stop and check payment history. Never automate a second
  payment. See [reconciliation](./legibility-operations.md#reconcile-a-payment).
- One address can present 60 payments a minute (per function instance), because an empty read is
  free and its payment can be presented again.
- x402 calls skip account metering and per-plan rate limits. The ledger records at most one
  confirmed outcome per payment. A pending payment prevents a duplicate charge until
  reconciliation. See [x402 payments](./data-model.md#x402-payments-a5).
- **Network is Base Sepolia (testnet). There is no live settlement yet:** the on-chain path is
  wired and testable but not carrying real money, pending a payee address
  (`/api/health` said `x402: off` on 2026-12-21) and then a funded buyer wallet. We do not custody
  funds; payment goes straight to `X402_RECIPIENT`.

## Rate limits

- Per-plan, enforced by the `rate_check(_user_id)` Postgres function: a 60-second sliding window
  count over `usage_events`, budget = `plans.rate_per_sec * 60` per minute (default 60/min for an
  account with no active subscription).
- The rate headers describe the window when checked. The window includes recorded misses
  and cache hits. Parallel reservations may reduce capacity further. A 429 has `Retry-After`.
- Key, rate, plan and reservation lookup failures stop the call. Return HTTP 503.
  The server cannot use an unavailable plan as permission to read. The refusal covers
  only this attempt. An earlier call may have counted. Respect `Retry-After` and reuse
  the original `Idempotency-Key` for a read retry. Without one, check usage first.
  A keyed MCP refusal also sets `Cache-Control: no-store`, including at the rate limit.

## Billing and metering

- A delivered product at confidence 0.7 or above is eligible to count. Unverified responses,
  nulls and weaker matches do not consume trusted reads. See [meter.ts](../src/lib/api/meter.ts).
- The server checks eligibility and reserves capacity under an account lock before calling
  the worker. A reservation lasts up to 90 seconds. It is neither a charge nor a trusted read.
  Active reservations can produce `429 allowance_busy`. A Free allowance or safety limit
  can produce `402 quota_exceeded` or `402 cost_fuse`.
- The server waits for usage confirmation. A delivery ID identifies one operation. If the
  client supplies an `Idempotency-Key`, keep it unique within the account and stable for a
  retry of that endpoint and input. Use 1 to 128 ASCII letters, digits, dots, underscores,
  dashes or colons. A JSON-RPC request ID alone has no replay protection.
- `409 read_pending` means wait. `409 read_recorded` supplies the prior receipt. The
  server does not replay product facts, which may have expired or been removed.
  A failed response has no product observation. The retry retains its status and
  charge decision with a null `request_id`. The internal ledger retains the request
  domain, cache flag, audit hash and available cost estimate for reconciliation.
  `409 idempotency_conflict` means a different operation already used that key.
  `503 usage_unconfirmed` may follow a committed usage event. Retry with the original key
  or reconcile usage before another call. For tool-level receipt failures, inspect
  `error.data` on JSON-RPC `-32095` and handle `-32094` as unconfirmed usage.
- **The 30-day trial (A8).** Precedence in `entitlement_check`: a paid subscription wins; else a
  live trial grant serves reads while under its allowance and its own cost fuse (`plan_id`
  `trial`); else the Free plan decides as before. Only when the grant is used up and Free refuses
  too is the answer `402 { error: "trial_used_up", ... }`, whose message says nothing was charged.
  A trial is never worse than Free, and it never touches Stripe.

Plans (trusted reads per calendar month, UTC):

| Plan    | Price   | Included trusted reads | Overage                     | Card |
| ------- | ------- | ---------------------- | --------------------------- | ---- |
| Free    | $0      | 1,000                  | none (hard stop at the cap) | no   |
| Starter | $29/mo  | 5,000                  | $0.01 / trusted read        | yes  |
| Growth  | $199/mo | 50,000                 | $0.005 / trusted read       | yes  |

Paid-tier overage is defined in `plans` but is **not yet auto-metered to Stripe**: the metered
reporter is founder-gated on a live billing canary. Until it ships, paid accounts are not hard
blocked at the cap (only free accounts are).

## Errors

Use [the error table](../src/content/api-reference.ts) and [retry guide](../src/routes/docs.errors.tsx).
A 200 with a null product is a miss. A provider outage can also look like a miss when
the worker has no candidates. A disallowed source can return 403. A failed transport,
invalid response or unconfirmed cache can produce 502. In MCP inspect the HTTP status,
JSON-RPC error and `result.isError` before reading `result.structuredContent`.

## Coverage

The separate worker owns retrieval and extraction. The app checks direct access before
dispatch and verifies the returned references against policy and persisted cache evidence.
It cannot enforce access at every intermediate worker hop. Name search can discover
a destination only after dispatch.

The restored record dated 6 July 2026 covers 63 held-out examples. The source archive
records 19 accepted matches among 51 products. Precision at the 0.7 threshold
was 1.0 (Wilson lower bound 0.832). The recorded match labels did not require agreement on
brand, currency and both price bounds. These figures do not measure current offer accuracy.

The [restored row](../supabase/migrations/20260923150000_restore_golden_eval_run.sql)
came from the public JSON after the original was lost. Checking those copies establishes
consistency. The separate [archive summary](../src/data/archived-evaluation.json) preserves
the fixed report values and counts for that one ID. For a permitted local recount, inspect
the worker's `test/eval-report.json` and `test/eval-rows.json` at revision
`6e63312563eff23dab205d4ae02da7b219a4484f`. Verify the report lists 19 above the gate,
then count returned products with confidence at least 0.7 using the recorded match flags.
The 63 examples include 12 negatives. Of 51 positives, 19 counted as matches (37.3%).
Three labels are disputed. With those three set aside, 16 of 48 positives were accepted.
The raw report lists expected calibration error of 0.1923. The saved row rounds it to 0.19.
Require a fresh, independently labelled evaluation before using these figures as a target.

**Offer terms.** Since 23 December 2026 the worker returns no product for negative amounts,
expired or future dates and mixed currencies, on a fresh read and on a cache hit. See
[the observation rules](./legibility-operations.md#check-a-product-observation) and the
[controls that passed](./legibility-operations.md#evidence-from-23-december), which used
synthetic pages. A second request cannot prove what the first contained. Keep a separate
measure of confirmed outcomes.

## Webhooks

Not built. There is no webhook delivery, no `resolution.done` event, and no signed callback. The
v1 tools are synchronous, so there is nothing to fan out. The `webhooks` and `webhook_deliveries`
tables exist but are reserved and unused; do not describe a webhook contract to customers until it
ships.

## Why these decisions

- An agent needs evidence to decide whether to spend a read. MCP discovery remains free.
- A reader can miss. Meter the qualifying product, and keep processing costs visible separately.
- The confidence gate is a counting rule. It cannot authorise a purchase on its own.
- Cap comparison fan-out at five. Report partial results and original currencies.

Last reviewed in a local build on 23 December 2026.
