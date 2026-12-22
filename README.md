# Legibility

Typed product data for software agents. One call turns a product URL, a GTIN barcode, or a fuzzy
product name into a typed product object with per-field confidence, a price expressed as a band,
the source method, and the per-call cost stamped in the response. It is exposed over both REST and
MCP. Calls use an API key; per-call payment in USDC over x402 is built and currently off (see Status).

**What it is here to achieve:** outside production agents that make trusted reads every week and pay
per call. The number and its deadline are in [`docs/NORTH_STAR.md`](./docs/NORTH_STAR.md); this week's
reading, the gap and the one next step are in [`NOW.md`](./NOW.md). Work that does not put an outside agent on the API comes second.

**Status: live, private beta.** App at https://legibility.io. All four tools, key auth, trusted-read
metering, per-plan quota, the dashboard, Stripe checkout wiring and the MCP server are deployed. Two
payment paths are still shut: no card payment can complete until the Stripe account can charge, and
x402 (Base Sepolia testnet) reports `off` in `/api/health`, read 2026-12-21, because no payee address
is set. Both ways out are in [`docs/OUTSTANDING.md`](./docs/OUTSTANDING.md). The former hosts `onplinth.io`, `plinth-tan.vercel.app` and
`plinth.sh` are dead: use the URL above.

## Why Legibility (the five wedges)

1. **MCP-native, with x402 micropayments.** The same tools an agent can discover over MCP, payable
   in USDC on Base (Sepolia testnet in beta) per call, with no human signup.
2. **Cost stamped in every response** (`cost_usd`). No opaque credit bundles.
3. **Calibrated confidence with a 0.7 trust gate.** Confidence is an isotonic-calibrated
   probability, so `0.7` reads as "about 70 percent likely correct." Only results at or above the
   gate are treated as trusted, cached, and billed.
4. **Price as a band, not a number:** `{ low, high, currency, as_of, n_sources }`.
5. **One typed schema across URL, GTIN, and fuzzy name.**

## Honest scope (what returns a trusted object today)

Legibility's trusted coverage is **structured and verified data**, not "any URL":

- **JSON-LD** `schema.org/Product` that actually serves to a browser request.
- **Shopify** storefronts (currency resolved via `/meta.json`, so the price band forms).
- **GTIN / barcode** lookups (identity object; price where a source carries it).
- **OpenGraph** product pages, admitted through a verified prior.

Everything else is scored honestly and usually returns `product: null` at low confidence rather than
a guess. In particular, **bot-hostile retailers (Apple, Nike, Lego and similar) block the datacenter
IP** and do not return a trusted object today. The worker's Bright Data Web Unlocker
fallback (fallback-only, pay-per-success, cost-capped) is configured in its production environment
(read 2026-11-15), but no trusted read of those retailers is recorded, so do not promise one. Fuzzy-name resolve (Exa) works when the Exa account has credits. This scope
reduction is recorded in `worker/docs/decisions/og-scope.md`. (Every `worker/` path in this repository's
documents means the separate `krishanraja/legibility-worker` repository.)

A `null` or below-gate read is not a failure of billing: it costs the caller nothing and does not
consume quota (see Billing).

## Quickstart

1. Sign in at https://legibility.io and create an API key (`lgk_...`) in the dashboard. The
   full key is shown once.
2. Call `read_product`. A GTIN always returns a trusted identity object:

   ```bash
   curl -X POST https://legibility.io/api/v1/read_product \
     -H "authorization: Bearer lgk_your_key" \
     -H "content-type: application/json" \
     -d '{"gtin":"8076800195057"}'
   ```

   A structured-data or Shopify URL works the same way:

   ```bash
   curl -X POST https://legibility.io/api/v1/read_product \
     -H "authorization: Bearer lgk_your_key" \
     -H "content-type: application/json" \
     -d '{"url":"https://www.allbirds.com/products/mens-wool-runners-natural-grey"}'
   ```

3. You get back a typed product, `field_confidence`, an overall `confidence` (the calibrated
   probability), a `legibility_id` (a stable opaque id for that trusted product), a price band, the
   `method`, the `calibration_version`, and `cost_usd`.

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

Quota is enforced by the `entitlement_check` RPC, which returns `402` **before** the worker call is
made (a free-tier cost fuse backs this up), so the free tier is a genuine hard stop, not an invoice
surprise. Paid-plan **metered overage is not yet reported to Stripe** (roadmap; founder-gated on a
live canary), and **webhooks do not exist** (roadmap only). Subscribe and manage from the dashboard
at `/dashboard/billing`.

**30-day trial.** An admin can give an account one free trial of up to 30 days (default 5,000
trusted reads, its own cost fuse, no card, nothing charged), from `/dashboard/waitlist`, Trials.
While it is live the account reads under the trial; when the trial is used up the Free plan
decides, so a trial is never worse than Free. Only if both are used up does the API return `402`
`trial_used_up`. After day 30 the account is on Free. Founding 200 sign-ups get the trial
automatically only when `FOUNDING_AUTO_TRIAL=true` (off). Nothing about a trial touches Stripe.

## Trust, calibration, and instrumentation

- **Content validity.** The worker separates real products from 404s, block pages, and homepage
  redirects with a deterministic-first content check, backed by a Haiku verifier on ambiguous pages. It is on when the
  worker has an Anthropic key and off with `LEGIBILITY_LLM_VERIFY=0` (`worker/src/isproduct.ts`).
- **Calibrated confidence.** Confidence is passed through an isotonic calibration
  (`worker/src/calibrate.ts` + `calibration.json`) fit on a held-out golden split, so the number is a
  probability, not a coverage proxy. On that split: precision at the gate 1.0 (Wilson lower bound
  0.832), adversarial rejection 1.0, GTIN recall 1.0, zero crashes (measured 2026-07-06, n=63).
- **Stable identity.** Every trusted product mints an opaque `legibility_id` that is stable across reads
  and returned in the response and stored in `product_cache`.
- **Every call is an observation.** Each call is stamped with its confidence, method, domain,
  envelope hash, and `calibration_version`.
- **Outcome closure.** Agents can report whether a Legibility answer led to a real buy via
  `POST /api/v1/report_outcome` (rows land in `outcome_reports`).
- **North Star + metrics.** `northstar_weekly_keys` (the North Star number), `northstar_weekly` and `trust_rate_by_method` RPCs, an admin
  `/dashboard/metrics` page, and a daily `ops_daily` rollup with a kill-floor alert are all live.
  See [`docs/KILL-CRITERIA.md`](./docs/KILL-CRITERIA.md).

## Architecture (short version)

- **This repo:** the TanStack Start app (marketing site, dashboard, REST `/api/v1/*`, MCP
  `/api/mcp`, Stripe billing). Deployed on Vercel (Node / Fluid Compute functions).
- **Extraction worker:** a separate deploy (`krishanraja/legibility-worker`) that does the real
  extraction (JSON-LD, OpenGraph, Shopify, barcode) with a browser User-Agent, runs the
  content-validity check, and scores calibrated confidence. `extractProduct` never throws: a hard
  domain returns a null envelope, not an error. The app proxies tool calls to it.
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

Workflow: branch, PR, green CI, squash-merge. CI is a gitleaks secret scan plus, as hard gates:
the em dash check, `bun run format:check`, `bunx tsc --noEmit`, `bun run lint`,
`bunx vitest run --coverage` (100% on the money path, plus the PGlite migration tests), `bun run
build`, the calibration and plan checks against the database (when its secret is present),
`bun scripts/build-llms-full.ts --check` and `bun scripts/check-geo.ts`
(`docs-internal/contributing.md` has each one). Vercel auto-deploys `main` and builds previews on
PRs. House style: no em dashes in `src/`, `docs/`, `docs-internal/`, `public/` or this file.
