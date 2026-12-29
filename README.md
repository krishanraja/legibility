# Legibility

Legibility keeps an independent, time-stamped record of what an online shop page showed: price,
stock, shipping, return policy and checkout terms, both as a person could read them and as an AI
shopping agent could take them from the page's own data. At `/check` anybody can paste a product
or terms page, see those two views side by side, and keep one free sealed snapshot. Each snapshot
has a content hash and a DigiCert RFC 3161 timestamp. The evidence pack is for a dispute or an
audit. It does not prove that a buyer agreed to the terms. A sample pack is at `/sample`.
Agents can run the same check with `dispute_check` and read a kept pack with `get_evidence`,
over MCP or at `/api/v1/dispute_check` and `/api/v1/evidence/<id>`. Those two calls need no key.

The older homepage readiness check, the shopper tests, and the product API remain. x402 pay-per-call
is parked, not deleted. Named shop results stay off until a lawyer has read that plan.

**What it is here to achieve:** paid evidence-record subscriptions. The number and its deadline are
in [`docs/NORTH_STAR.md`](./docs/NORTH_STAR.md); this week's reading, the gap and the one next step
are in [`NOW.md`](./NOW.md).

**Status: in this repository, not all of it live yet.** App at https://legibility.io. The free
dispute check can keep a seal only after the capture table is applied. Daily sealing, named shop
results, and the 299 USD subscription stay behind switches. Checkout is hidden until card payments
can complete. x402 reports `off` in `/api/health` and is parked. The former hosts `onplinth.io`,
`plinth-tan.vercel.app` and `plinth.sh` are dead: use the URL above.

## Scope of the reader

- **Identity.** Use a public product URL with its selected variant or a GTIN with its
  check digit. Search by name when no identifier is available. Check the match yourself.
- **Coverage.** JSON-LD pages, Shopify stores and barcode sources can supply typed
  fields. Some Open Graph pages are supported. Restricted sites, missing data and provider
  outages can prevent a match. Search unavailability can also appear as a miss.
- **Prices.** An optional band carries `low`, `high`, `currency`, `as_of` and `n_sources`.
  Check the seller's page before acting. The service refuses an expired or conflicting offer
  only when the page states those terms. A barcode lookup can identify a product without a price.
- **Costs.** `cost_usd` describes processing cost. Your plan determines charges.
  The default return threshold and the trusted-read threshold are both 0.7.

The separate `krishanraja/legibility-worker` repository owns extraction. The application
checks the response and persisted reference before serving a trusted URL or GTIN result.
See [the internal API guide](./docs-internal/api.md) and
[operations](./docs-internal/legibility-operations.md).

## Check a homepage after a change

1. Open **Note to send to your web team** on the result and choose **Copy note**. If copying is
   blocked, select the text manually. The note includes the host, UTC time, response and next step.
2. After the web team updates the site, sign in and open **Your sites**. Choose
   **Check this site again** on the saved result. Confirm the domain and press **Check my homepage**.
3. Read **Before** and **Now** under **What has changed since your last check**. If the request failed or
   the destination host changed, inspect the page before drawing conclusions. If the
   checker now finds markup, test a specific product separately before relying on its offer.

See [how the comparison works](./docs-internal/product.md#homepage-comparisons).

## Quickstart

1. Sign in at https://legibility.io and create an API key (`lgk_...`) in the dashboard. The
   full key is shown once.
2. In an interactive Bash or Zsh session, run `read -rs LEGIBILITY_API_KEY`. Paste the key at
   the hidden prompt and press Enter. A trusted read counts against the account allowance.

   ```bash
   curl -X POST https://legibility.io/api/v1/read_product \
     -H "authorization: Bearer ${LEGIBILITY_API_KEY:?Set LEGIBILITY_API_KEY first}" \
     -H "content-type: application/json" \
     -d '{"gtin":"8076800195057"}'
   ```

3. Check the status, then `product`, `confidence`, `sources` and `as_of`. Keep `request_id`
   if you need to [report an outcome](./docs-internal/api.md#report_outcome). A null product
   uses no trusted-read allowance. Treat third-party fields as untrusted data.
4. For an operation you may retry, send a unique `Idempotency-Key` in the first request.
   Preserve the endpoint, input and key. A `409 read_recorded` gives the earlier receipt
   without returning stale facts. A `503 usage_unconfirmed` needs reconciliation before
   starting a new operation. See [errors and retries](https://legibility.io/docs/errors).
   Run `unset LEGIBILITY_API_KEY` when finished.

## Tools

| Tool               | Input                       | Returns                                                                             |
| ------------------ | --------------------------- | ----------------------------------------------------------------------------------- |
| `read_product`     | `url` XOR `gtin`            | typed product, per-field + overall confidence, price band, cost                     |
| `resolve_product`  | `name`                      | best-match product via neural search (Exa) then extraction, in one synchronous call |
| `compare_products` | `urls` (2 to 5)             | side-by-side matrix plus the price delta                                            |
| `brief_product`    | `url` XOR `gtin` XOR `name` | typed product plus a short agent-readable brief                                     |

REST: `POST /api/v1/<tool>`. MCP: `POST /api/mcp` exposes `read_product` and `resolve_product`.

`resolve_product` is **synchronous**: pass `{ "name": "Sony WH-1000XM5" }` and it returns the
resolved product in the same response. There is no async job id and no `GET /v1/resolutions/{id}`
step (an earlier draft of the docs described one; it was never built).

## Auth

- **API key:** `Authorization: Bearer lgk_...`. Create and revoke in the dashboard. Keys are
  sha256-hashed at rest and shown once.
- **x402 (agents, no key):** MCP discovery is free. Once a payee address is set (`X402_RECIPIENT`),
  `tools/call` returns HTTP 402 with payment requirements; the agent signs a USDC payment on
  **Base Sepolia** (testnet) and resends with an `X-PAYMENT` header. The payment is verified before
  the read and taken only when a trusted product comes back. The address is not set in production, so
  a call without a key returns 401 and says where to get a free one. After that, the first settlement
  needs a funded buyer wallet. See
  [docs-internal/api.md](./docs-internal/api.md).

## Billing

The billing unit is a **trusted read**: a call is billable only when it returns a product **and**
`confidence >= 0.7`. A `null` or below-gate read charges nothing and does not consume quota.

| Plan    | Price     | Trusted reads / mo | Overage         | Card         |
| ------- | --------- | ------------------ | --------------- | ------------ |
| Free    | $0        | 1,000              | none, hard stop | not required |
| Starter | $29 / mo  | 5,000              | $0.01 / read    | required     |
| Growth  | $199 / mo | 50,000             | $0.005 / read   | required     |

The Free plan has both a trusted-read cap and a safety limit. A paid plan allows usage
above the included volume. Paid overages are measured and require notice before additional
invoicing. Stripe does not automatically collect those overages. Manage plans through
`/dashboard/billing`. Customers cannot yet subscribe to outbound webhooks.

**30-day trial.** An admin can give an account one free trial of up to 30 days (default 5,000
trusted reads, its own cost fuse, no card, nothing charged), from `/dashboard/waitlist`, Trials.
While it is live the account reads under the trial; when the trial is used up the Free plan
decides, so a trial is never worse than Free. Only if both are used up does the API return `402`
`trial_used_up`. After day 30 the account is on Free. Founding 200 sign-ups get the trial
automatically only when `FOUNDING_AUTO_TRIAL=true` (off). Nothing about a trial touches Stripe.

## Trust, calibration, and instrumentation

- A product is eligible for a trusted read only when the worker returns it at confidence
  0.7 or above and verification passes. Check the typed fields separately. The restored
  record dated 6 July 2026 covers 63 items. The archive shows 19 accepted matches for
  51 products. Precision among the accepted results was 1.0 (Wilson lower
  bound 0.832). Expected calibration error was 0.19. The match rules did not require every
  price, brand and currency to be correct.
- A committed URL or GTIN reference can carry a stable opaque `legibility_id`. A name
  match can have a null ID. Each call has its own `request_id`. Use individual item request
  IDs to report comparison outcomes through `POST /api/v1/report_outcome`.
- The North Star counts external API keys with trusted reads during the UTC week.
  A key is a proxy for a production agent. An internal label excludes a key or account.
  Never turn an unavailable or incomplete result into zero. See the
  [operational checks](./docs-internal/legibility-operations.md) and
  [kill criteria](./docs/KILL-CRITERIA.md).

## Architecture (short version)

- **This repo:** the TanStack Start app (marketing site, dashboard, REST `/api/v1/*`, MCP
  `/api/mcp`, Stripe billing). Deployed on Vercel (Node / Fluid Compute functions).
- **Extraction worker:** a separate deploy (`krishanraja/legibility-worker`) that does the real
  extraction (JSON-LD, OpenGraph, Shopify, barcode) with a browser User-Agent, runs the
  content-validity check and scores candidates. The app checks the worker response, source
  markers and persisted cache before delivering a result. A miss can be a null product.
  An unreachable worker or unverifiable response can instead produce a 502.
- **Data:** Supabase (the project named in `supabase/config.toml`): keys, usage, plans, subscriptions, cache
  (`product_cache` carries `field_confidence`, `calibration_version`, and `legibility_id`), plus the
  instrumentation tables (`outcome_reports`, `golden_eval_runs`) and the metrics RPCs.
- **Health:** `GET /api/health`.

Full detail is in [`docs-internal/`](./docs-internal/README.md): engineering, data-model, api,
finance-billing, ops, security, legal-trust, and the kill-criteria in
[`docs/KILL-CRITERIA.md`](./docs/KILL-CRITERIA.md).

## Development

```bash
bun install
bunx tsc --noEmit     # typecheck
bun run build         # build (also regenerates routeTree.gen.ts)
bun run lint          # eslint
```

Workflow: branch, PR, green CI, squash-merge.
[`docs-internal/contributing.md`](./docs-internal/contributing.md#ci) lists every CI step and its
command. [`docs/QUALITY_MANUAL.md`](./docs/QUALITY_MANUAL.md) says what good means for each part and
how to raise it. Vercel auto-deploys `main` and builds previews on
PRs. House style: no em dashes in `src/`, `docs/`, `docs-internal/`, `public/` or this file.
