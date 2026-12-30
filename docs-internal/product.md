# Product

## Vision

More and more buying is done by an AI agent on a person's behalf. When that purchase is disputed,
somebody has to show what the shop's page said that day, to a person and to the agent. Legibility is
the independent witness: it reads the page both ways, has an outside clock sign the record, and
sells that evidence for disputes and audits (Ruling, Krish, 2026-12-29).

## What makes it worth paying for

See [README.md](./README.md). Every change, page and demonstration should serve at least one of
those five points.

## Target users

- **Payments, fraud and operations leads** at mid-sized and large online retailers, and the people
  who answer card disputes for them. They pay.
- **Dispute platforms and agents** that need a dated record. They call the same two tools over REST
  or MCP.
- **Developers who look products up.** They use the product API, which is a separate product with its
  own plans.

## Jobs to be done

1. "Show what this page said when the buyer bought."
2. "Tell me where our page and its data disagree, before a buyer does."
3. "Give the bank something it can check without trusting us."
4. "Turn this address or barcode into product facts." (the product API)

## What a subscription does not do yet

The 299 USD subscription can be sold, kept and counted once Stripe can charge. It does not yet give a
subscriber more than the free check: no list of their records, no pages sealed for them each day.
Decide and build that before selling it ([outstanding](../docs/OUTSTANDING.md)).

## Saved homepage checks

The homepage check left the site on 29 December 2026. Checks saved before then stay in the
dashboard, where two readings of one site can still be compared. The rules below cover those.

The question is whether the checker saw different markup in the initial HTML.
A saved reading gives the owner a starting point. Opening the checker does not contact
the site until the owner submits. Changing the domain clears the comparison.
The developer note works with a single reading too. It includes no sign-in link or
account identifier. Review the host and diagnostic detail before sharing it.

Compare only readings for the same host with strictly increasing timestamps.
Check both HTTP results and the recorded redirect hosts. A refusal, timeout or older
tag-count result leaves a gap in the evidence. A warning disappearing means only
that this check did not see it. Equal recorded evidence can hide changes elsewhere
on the page. The comparison uses recorded fields and cannot reconstruct source HTML.

For acceptance, recheck a saved site, compare both UTC timestamps and copy the note.
Repeat with clipboard access denied, then change hosts and confirm the old evidence
is absent. Check the uncertain cases in [the comparison tests](../src/components/check-change.test.ts).

## Non-goals of the product API (v1)

- Live order placement, checkout, or fulfilment.
- Stock or inventory feeds.
- Reviews aggregation as a primary product.
- Image generation, copy rewriting, marketing assets.
- A scraper-as-a-service for non-product pages.

## Scope: what the product API trusts today (A-reduced)

These methods can produce a result above the 0.7 gate. Structured data
and eligible OpenGraph pages do not guarantee an exact offer. Review
[the observed limits](./legal-trust.md#product-claims) before a demonstration.

- JSON-LD `Product` that actually serves (many retailers).
- Shopify storefronts (product JSON, with currency read from `/meta.json`
  so a price band forms).
- GTIN / barcode lookups.
- OpenGraph pages, when the signal is strong enough to verify.

Treat challenge pages and blocked retailers as outside committed scope.
Historical notes report a fallback provider configured in November. Provider
status, permission, coverage and budget need independent verification. Name
resolution depends on search access. The historical scope decision is
`docs/decisions/og-scope.md` in the worker repository.

## Magic moments of the product API

1. **First trusted object.** A permitted URL or GTIN returns a product,
   confidence, source information and a request ID. Earlier demonstrations
   reported an Allbirds product and GTIN lookups. Repeat with a current,
   independently verified item before making an accuracy claim.
2. **Repeat read.** An eligible cache hit returns field confidence,
   `legibility_id` and `calibration_version`. A priced entry is reused for
   less than one hour, an unpriced one for up to seven days.
   Compare cost and latency on the same reference. Check the seller for
   current price, currency and availability.
3. **Parked: the agent pays for itself.** An agent hits a 402, pays over x402 when a trusted read
   comes back, and gets the answer with no human signup. Built for Base Sepolia (testnet), with
   no settlement yet, and **not reachable today**: production has no payee
   address set. x402 was parked on 29 December 2026.

## Roadmap

The following inventory records the deployment report of 21 December 2026.
The [23 December release](./legibility-operations.md#evidence-from-23-december)
came after it. Verify the actual worker revision, provider settings, database
and controls before relying on it.

**Reported as deployed:** marketing site with an honest hero (the console shows a
real captured call, not a mock), dashboard (keys, usage, billing, overview),
auth, single secret API key (`lgk_`), all four tools over REST (`read_product`,
`resolve_product`, `compare_products`, `brief_product`), `read_product` and
`resolve_product` over MCP at `/api/mcp`, the extraction worker with a
content-validity stage, calibrated confidence, and price bands, per-plan
quota enforcement, trusted-read metering, Stripe billing (checkout + portal +
webhook, with no verified live paid activation), x402 verify-and-settle on Base Sepolia
(testnet; shipped, but off in production on 2026-12-21), the full data model with RLS, `/api/health`, CI, and interim legal
pages.

`resolve_product` is **synchronous**: it takes `{ name }` and returns the
resolved object in the same call. There is no async job id and no
`GET /v1/resolutions/{id}`. That endpoint never existed.

**Instrumentation and moat (live):** an opaque `legibility_id` is minted per
trusted product and is stable across reads (returned in the response and
stored on `product_cache`); every call is stamped with
`confidence` / `method` / `domain` / `envelope_hash` / `calibration_version`;
an `outcome_reports` table plus `POST /api/v1/report_outcome` lets an agent
report when a Legibility answer led to a real buy; `golden_eval_runs` records
precision at the gate; the `northstar_weekly` and `trust_rate_by_method`
RPCs and an admin `/dashboard/metrics` page read the API measures; `ops_daily`
monitoring plus a kill-floor alert at a 0.60 trust rate run on `pg_cron`.

**Roadmap, not built (do not sell as shipped):** outbound webhooks (there are
no async events in the sync-tool v1, so webhooks do not exist), automatic
metered overage billed to Stripe (founder-gated on a live canary), mainnet
x402, SDKs (TS first, then Python), `compare_products` / `brief_product` over
MCP, coverage of blocked retailers and regional caches.

**Founder-gated before paid GA:** counsel review of the interim legal, the
paid-GA flip, a live Stripe canary to prove the subscription-activation
webhook and metered overage end to end, an Exa credit top-up for name-resolve,
and an x402 payee address plus a Base Sepolia faucet drip for a recorded
settlement. Each has its way out in [../docs/OUTSTANDING.md](../docs/OUTSTANDING.md).

## Success metrics

- **North Star:** paid evidence-record subscriptions, counted from active rows in
  `evidence_plans` with internal accounts left out. The target and deadline are in
  [../docs/NORTH_STAR.md](../docs/NORTH_STAR.md) and the reading is in [../NOW.md](../NOW.md).
- **Before that:** pages checked and records kept (`shop_captures`). Nobody has set a target.

The rest are measures of the product API.

- **Kill metric:** weekly trusted reads per active account, with the stop
  conditions in [../docs/KILL-CRITERIA.md](../docs/KILL-CRITERIA.md). A trusted read is a
  call that returned a product at confidence >= 0.7. Use [the measurement rules](./legibility-operations.md)
  to check the eligible population. A threshold is not a current validation
  result. Retain the original cohort and calibration version with any quote.
- **Activation:** time from sign-in to first trusted read on `read_product`.
  Target under 3 minutes.
- **Retention:** week-over-week repeat rate.
- **Monetization:** free-to-paid conversion at the trusted-read cap; agent
  share of revenue via x402 (at mainnet). The billing unit is the trusted
  read: a null or below-gate response charges nothing and consumes no quota.
  Free tier is 1000 trusted reads/mo with a hard stop (no overage, no card).
  Starter is $29 for 5000 ($0.01 overage), Growth is $199 for 50000 ($0.005
  overage). Overage rates are defined for the paid plans, but automatic
  metering of overage to Stripe is not yet wired: it is founder-gated on the
  live canary.
- **Quality:** trust rate (share at or above 0.7, via `trust_rate_by_method`),
  cache hit rate, takedowns per week. The historical held-out
  evaluation reported precision 1.0 at the gate (Wilson low 0.832), adversarial
  rejection 1.0, GTIN recall 1.0 and zero crashes. Check the labels, sample
  size and version before reuse. Keep offer accuracy and price freshness
  separate from this historical product-level measure.

## Domain

The live surface today is https://legibility.io. DNS is delegated to Vercel and SSL is
issued. Do not reference `onplinth.io`, `plinth-tan.vercel.app` or `plinth.sh`. They are dead.

---

Last reviewed: 2026-12-30.
