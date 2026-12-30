# Legibility: outstanding checklist

This list exists to clear the way to the North Star: paid evidence-record subscriptions
([`NORTH_STAR.md`](NORTH_STAR.md) has the target and deadline, `NOW.md` the reading). Last updated
2026-12-30.

**Clear these first. Each one stands between a buyer and a paid subscription:**

1. **Card payments.** Finish Stripe onboarding, so the account can charge (Krish).
2. **The price.** Create the 299 USD monthly price in Stripe, set `STRIPE_EVIDENCE_PRICE_ID`, then
   turn on `LEGIBILITY_EVIDENCE_BILLING` (Krish; in that order).
3. **What a subscriber gets each month.** The code can take the subscription and count it. It does
   not yet give a subscriber anything the free check does not (Krish to rule, then a session builds).
4. **A first real seal.** The table is live and holds no record yet (read 2026-12-30). One real check
   on a page Krish chooses proves the clock, the store and the pack together. The record is permanent.

**Parked, not outstanding:** anything below about x402. It stays off unless Krish reopens it.

**Public index incident, 23 December.** The previous sweep and stored view disagree. The
[incident record](../docs-internal/legibility-operations.md#public-index-incident-23-december)
explains the publication hold and recovery check.

## Founder actions from the growth engine's app contract (A1 to A8, 2026-10-27)

All eight are deployed (PRs 45 to 51, with their migrations); the Founding 200 page stays paused until the Turnstile keys exist, and `server.json` is not yet published. What is left
needs Krish:

- [ ] **Create the Turnstile keys** to open the Founding 200 page, which shows "paused" until then
      (`docs-internal/ops.md`, "Open the Founding 200 page").
- [ ] **Create the MCP Registry publishing key, publish `server.json`, and submit the directory
      listings** (`docs-internal/ops.md`, "Publish to the MCP Registry"). **Missed: it was due by
      5 November.** On 2026-12-21 the registry returned nothing for "legibility" and
      `/.well-known/mcp-registry-auth` was still 404. Done when both answer.
- [ ] **Mark the three key events in Google Analytics admin**: `generate_lead`, `sign_up` and
      `test_run`.
- [ ] **Give the growth export a dedicated token.** Today it accepts the growth engine's Control
      Center bearer, so rotating that bearer breaks it (`docs-internal/ops.md`, "Growth export
      token").
- [ ] **Confirm or change the trial defaults.** A8 shipped with the proposed defaults under the A1
      to A8 go-ahead: 5,000 trusted reads, the clock from the grant, Free from day 30, and
      automatic trials for Founding 200 sign-ups off (`FOUNDING_AUTO_TRIAL`).
- [ ] **Add the engine, CI, demo and smoke accounts to the internal list** as each is created
      (`/dashboard/metrics`). Today the list holds one account, Krish's.

## Founder actions (blocking GA)

- [x] **Apply migration `20261222010000_takedown_marker_and_view_rights.sql`.** Applied with the
      other pending migrations on 2026-12-23 (`docs-internal/legibility-operations.md`, "Evidence
      from 23 December"). It keeps a taken-down page from being read again, and closes the two index
      views to the public key. Still to read live: that the Supabase security advisor no longer
      lists `domain_latest` and `cohort_readability`.

- [ ] **Parked with x402: set the payee address.** Do nothing here unless Krish reopens x402. `/api/health` reported `x402: off` on 2026-12-21, so no agent
      can pay. Since 2026-12-22 a call without a key is told how to get a free one, where it used to
      be asked to pay the zero address, and a payment is taken only for a trusted read.
      `docs/PHASE-0-RECONCILIATION.md` recorded the variable as set on 2026-08-06; when it was lost
      is not recorded. Set `X402_RECIPIENT` (a public wallet address) in Vercel, Production, and
      redeploy. Done when `/api/health` says `x402: configured`.

- [ ] **Rotate the exposed secrets.** Delete the old `sk_live` Stripe secret keys that were pasted
      in chat (Stripe Dashboard, Developers, API keys), and reset the service-role key of the old
      Supabase project (used until 2026-09-23, now CTRL's). Creating a new key does not revoke the old one, and nothing in production depends on the
      old ones anymore. A `gitleaks` gate is now in CI to stop future leaks.

- [x] **Add a Bright Data payment method and zone.** The worker's production environment has the
      Web Unlocker token and zone set (names read 2026-11-15 in the worker repository), and Krish
      ruled the same day to keep it. The fallback is therefore on for blocked pages. What is still
      open is proof, under "Agent-doable follow-ups".

- [ ] **Top up Exa credits.** Fuzzy-name `resolve_product` is wired and synchronous, but neural
      search returns nothing when the Exa account is out of credits. Fund Exa to make name-resolve
      live.

- [ ] **Activate card payments on the Stripe account.** The live account reports
      `charges_enabled: false` and
      `capabilities.card_payments: inactive`, with no outstanding requirement listed. Only
      `transfers` is active. Everything downstream is wired (secret key, the live webhook endpoint,
      whose events are listed in `docs-internal/ops.md`, "Stripe webhook gap", and the
      `starter` and `growth` rows now carry their live price ids), so checkout will build a
      session and fail at payment until the account itself can charge. That is Stripe
      onboarding, not code.

- [ ] **Run the Stripe live canary.** Checkout and the signature-verified webhook are verified in
      test mode. To close the last billing gaps (test/live isolation, webhook idempotency, and
      **metered overage reported to Stripe**, which is not yet wired), provide an `sk_test_` key for
      the agent to drive, or authorize one refunded live charge as a canary. Auto-overage-to-Stripe
      stays off until this passes.

- [x] **Point `legibility.io` at Vercel.** Done. DNS is delegated, SSL is issued, and
      `https://legibility.io/api/health` returns `status: ok`. `APP_ORIGIN` in
      `src/config/product.ts` is set to `https://legibility.io`.

- [x] **Redirect the dead `onplinth.io` to `legibility.io`.** Done 2026-08-06. It was verified
      at account level but attached to no project, which is why it served
      `DEPLOYMENT_NOT_FOUND`. Both `onplinth.io` and `www.onplinth.io` are now on the
      Legibility project as 308 redirects to `legibility.io`, so nothing under the old name is
      orphaned. Verified live.

- [x] **Make the apex canonical and remove the duplicate host.** Done 2026-08-06. Vercel had
      `www.legibility.io` as primary with the apex 308-ing to it, while every piece of
      metadata (`APP_ORIGIN`, `og:url`, JSON-LD, robots, mcp.json and all 12 sitemap URLs)
      declared the apex. Every sitemap URL therefore redirected. Flipped: the apex is now
      primary and `www` redirects to it, so sitemap URLs return 200 directly. Also removed
      `plinth-tan.vercel.app`, which was still serving a complete third copy of the site under
      the old brand.

- [x] **Enable leaked password protection.** Done 2026-08-06 via the Supabase Management API.
      `password_hibp_enabled` is now true and the minimum password length is raised from 6 to 10. The corresponding Supabase security advisor WARN is cleared.

- [x] **Repoint the worker URL at `legibility-worker.vercel.app`.** (The variable was
      `PLINTH_EXTRACTOR_URL` then; it is `LEGIBILITY_EXTRACTOR_URL` since 2026-09-23.) Done 2026-08-07 for
      both production and preview. The value is now
      `https://legibility-worker.vercel.app/extract`. The path was confirmed by probing rather
      than assumed: `/extract` returns 401 (exists, needs the bearer token) and every other
      path returns 404. The env var is marked **sensitive**, so its previous value could not be
      read back to diff against; the swap was safe regardless because the worker project has
      both `legibility-worker.vercel.app` and `plinth-worker.vercel.app` attached and both
      serve the same deployment.

      **Takes effect on the next production deploy** (the merge of PR #28). After that, confirm
      `/api/health` still reports `worker: ok`, then detach `plinth-worker.vercel.app` from the
      worker project.

- [x] **Rename the worker service string.** Done: `/health` answers `legibility-worker` on both
      hosts (read 2026-12-21).

- [ ] **Detach `plinth-worker.vercel.app` from the worker project.** It still served the worker on
      2026-12-21, and `/api/health` reports `worker: ok` on the new host, so nothing here needs it
      (Vercel, the worker project, Domains).

- [x] **Generated a Protection Bypass for Automation secret** (2026-08-07), scope
      `automation-bypass`, so CI can reach preview deployments without disabling SSO. Previews
      stay private: SSO protection remains on for `all_except_custom_domains`.

- [ ] **Add the bypass secret to GitHub Actions secrets.** Needs a human, because the value is
      a credential and should not pass through a chat transcript. Copy it from Vercel:
      **Project Settings, Deployment Protection, Protection Bypass for Automation**. Add it to
      the repo as `VERCEL_AUTOMATION_BYPASS_SECRET`
      (Settings, Secrets and variables, Actions). Phase 3 then reaches previews by sending
      `x-vercel-protection-bypass: <secret>` (and optionally
      `x-vercel-set-bypass-cookie: true`) on every Playwright, axe and Lighthouse request.

- [x] **Repoint the Stripe webhook URL** to the new origin. Done 2026-09-23: the live endpoint
      points at `https://legibility.io/api/stripe/webhook` and the one at the deleted deployment
      was removed (`docs-internal/finance-billing.md`).

- [ ] **Counsel review of the interim legal** (`/terms`, `/privacy`) before paid GA.

- [ ] **Flip to paid GA** when ready (the go-live decision).

## Founder actions (optional / verification)

- [ ] **Parked: x402 live settlement.** Earlier in the beta a real signed payment reached the facilitator and
      returned `insufficient_balance`. Today the payee address comes first (above); then funds. For an
      on-chain `200`, the agent generates a persistent buyer wallet, you drip it a little Base Sepolia USDC
      from a faucet, and the agent runs the buyer client once.

- [ ] **Design partners.** The moat is outcome-closing traffic: agents reporting, via
      `POST /api/v1/report_outcome`, that a Legibility answer led to a real buy. Line up 2 to 3
      procurement or catalogue design partners so real outcomes start compounding into the golden
      set and `trust_rate_by_method`. This is a commercial action, not an engineering one.

## Agent will do automatically when unblocked

- [x] **Repoint to `legibility.io`**: done, `APP_ORIGIN` is `https://legibility.io` (see above).
- [ ] **Enable metered overage** once the Stripe live canary passes.
- [x] **Remove the Bright Data fallback path.** Done on 26 December 2026 in `legibility-worker`: a
      shop that turns the reader away has given its answer, and the read comes back empty. The two
      settings `BRIGHTDATA_API_TOKEN` and `BRIGHTDATA_ZONE` are no longer read and can be deleted
      from the worker's Vercel project.
- [ ] **Update the Vercel env** if any further key rotations happen (paste the new key).

## Agent-doable follow-ups (not yet built)

- [ ] **Publish the next answer.** The hub's newest post is 2026-10-21, and the weekly job fails until
      a new one ships (`docs/ANSWER-HUB.md`; the first candidate in `docs/answers-backlog.md` is
      `what-is-a-trusted-read-and-when-is-an-api-call-billed`).
- [ ] **Say what we can read at the hard retailers.** The paid fallback for shops that turn us away
      was withdrawn on 26 December 2026. Read one Apple, one Nike and one Lego product through the
      API, record confidence, method and cost, then make `public/llms.txt`, the site and the
      internal docs say the same thing.

- [ ] **Onboarding "Run it now" inline first call** (the magic-moment UX on the dashboard). The
      quickstart page has linked sign-in, key creation and a guarded first read since 2026-12-20;
      the call inside the dashboard is still to build.
- [ ] **Alert delivery by email** (Resend via `pg_net`), once the channel and key exist. Until then
      the production reader workflow fails twice a day while an alert or a takedown request waits.
- [ ] **Metered-overage reporter**, verified end to end (blocked on the Stripe live canary above).

## Done and verified (the fix run)

- **Engine works.** Content-validity stage (`worker/src/isproduct.ts`, deterministic-first with a
  Haiku verifier, off with `LEGIBILITY_LLM_VERIFY=0`), rewritten `confidence.ts` (coverage trap killed, fuzzy
  title clustering, OpenGraph prior), and isotonic calibration (`worker/src/calibrate.ts` +
  `calibration.json`). Confidence is now a calibrated probability. On a held-out golden split:
  precision at the gate 1.0 (Wilson lower bound 0.832), adversarial rejection 1.0, GTIN recall 1.0,
  zero crashes. `extractProduct` never throws (null envelope on hard domains); the fetch used a
  browser User-Agent until 26 December 2026 and now gives the reader's real name; Shopify currency resolves via `/meta.json` so bands form.
- **Billing on the trusted-read unit.** `usage_events.billable` = product returned AND
  `confidence >= 0.7`; nulls and below-gate reads cost nothing and do not consume quota. Free =
  1,000 trusted reads / mo, hard stop, no card. Starter $29 / 5,000, Growth $199 / 50,000. Monthly
  quota enforced by the `entitlement_check` RPC (`402` before the worker call) plus a free cost fuse.
- **Trust instrumentation and moat seeds.** Opaque `legibility_id` minted per trusted product and stable
  across reads; every call stamped with confidence / method / domain / envelope hash /
  `calibration_version`; `outcome_reports` table + `POST /api/v1/report_outcome`; `golden_eval_runs`
  records precision at the gate; `product_cache` returns real `field_confidence` on hits.
- **API measures and monitoring** (called the North Star until 29 December 2026). `northstar_weekly` and `trust_rate_by_method` RPCs, an admin
  `/dashboard/metrics` page, an `ops_daily` rollup, a kill-floor alert at 0.60 trust rate, and
  `kill_dashboard()` on `pg_cron`. All live in the DB with an honest zero baseline (no real traffic
  yet in private beta).
- **Surfaces reconciled.** Real captured-call hero (no fabricated object), working mobile nav,
  copy-paste curls that succeed verbatim, and the beta-theater and vapor-webhook copy removed. GET on
  POST-only API routes now returns `405`.

See `KILL-CRITERIA.md` for the kill metric and the live kill dashboard, `NORTH_STAR.md` for the
North Star, and `NOW.md` at the repository root for where things stand today.
