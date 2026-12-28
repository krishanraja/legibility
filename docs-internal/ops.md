# Ops

## Deploy

- The app is on **Vercel**. `main` auto-deploys; every PR gets a preview. CI
  (`.github/workflows/ci.yml`) runs a `secret-scan` job (gitleaks) and a `verify` job, every step
  a hard gate. A committed secret fails the build. [Contributing](./contributing.md#ci) lists each
  step in order.
- The **extraction worker** (`legibility-worker`) is a separate Vercel deploy.
- **Rollback:** promote the previous good deployment in the Vercel dashboard (or `vercel rollback`).
- **Migrations** go in this order: write the SQL in `supabase/migrations/`, test it in PGlite
  (`src/test/db/`), apply it to the Supabase project named in `supabase/config.toml` (Management
  API or MCP), and only then merge code that reads it. Never apply to any other project: the
  project this app used before 2026-09-23 now belongs to CTRL.
- `GET /api/health` returns `{ status, checks, ts }`. Expect 200 only with the
  extractor URL and token set, a valid worker health reply and no price hold.
  A 503 indicates degradation. Inspect `checks.worker` and `checks.priced_results`.
  Billing and x402 report configuration only. A healthy response cannot establish
  successful authentication, correct prices, current provider credit or a payment.

## Monitoring (pg_cron)

Two cron jobs run on the production Postgres. Both are service-role only.

### Cache TTL purge

`legibility-cache-purge`, every 30 minutes: `purge_product_cache()`. It deletes expired rows and
empties taken-down ones, keeping each as the marker that stops its page being read again. This is
migration `20261222010000`, applied with the rest on [23 December 2026](./legibility-operations.md#evidence-from-23-december).

### Daily rollup + kill-floor alert

`legibility-ops-daily`, 06:10 UTC: `compute_ops_daily()` then `check_kill_floor()`.

- `compute_ops_daily()` upserts one `ops_daily` row per day: `total_calls`, `trusted_reads`,
  `trust_rate` (trusted / total, the gate-pass rate), `error_calls`, `avg_latency_ms`,
  `total_cost_usd`, `active_accounts`. The independent [daily check](./legibility-operations.md#verify-yesterdays-rollup)
  verifies the last due UTC day against usage. An empty alert queue cannot verify the job.
- `check_kill_floor()` writes exactly one `ops_alerts` row per day (kind `trust_floor`) when the
  trailing 7-day trust rate is below **0.60** over at least 10 calls. That 0.60 is the
  KILL-CRITERIA floor (`docs/KILL-CRITERIA.md`).
- `kill_dashboard()` reports live trust rate, active accounts, outcome volume and the
  share of calls with a recorded URL host. Review a warning when it appears. The
  [eight-week decision](../docs/KILL-CRITERIA.md#kill-criteria) requires all three
  criteria and at least ten active accounts.

Alert DELIVERY by email (Resend via pg_net) is roadmap (P5.3): it needs a channel and key. Until
then the Production reader count workflow (`.github/workflows/production-readers.yml`, 06:43 and
18:43 UTC) is what tells a person. It fails for any undelivered `ops_alerts` row,
pending takedown, [payment awaiting confirmation](./legibility-operations.md#reconcile-a-payment)
or [free test awaiting a receipt](./legibility-operations.md#reconcile-a-free-test) for over
two minutes, or an unavailable count. Only counts belong in its public log.
Mark a delivery only after dealing with the alert.

The same workflow writes three readings to `NOW.md`: production agents, weekly builders (for
growth-legibility) and the share of trusted reads served from cache (for the worker).

## Runbooks

For a failed measurement, an old public index, a waiting request or an alert,
start with [Scheduled readings and incident recovery](./legibility-operations.md).
Keep the last confirmed value and its date. An unavailable measurement cannot establish zero demand.

### Extractor worker down

Symptom: tools return `upstream_unavailable` / `external_worker_not_configured`, or `/api/health`
shows `worker: down` (503).

1. Hit the worker's `/health` directly; check Vercel function logs for the worker project.
2. Confirm `LEGIBILITY_EXTRACTOR_URL` and `LEGIBILITY_EXTRACTOR_TOKEN` are set on the app. Without them
   `read_product` deliberately returns 503, not an unauthenticated call.
3. The worker owns the cache lookup. If it is offline the application cannot serve a cached
   quote. Verify with a controlled request and check for a nonbillable receipt.
4. A null product, HTTP error and unconfirmed receipt have different meanings. An unexpected
   worker body becomes `invalid_worker_result`. A failed permission check or unconfirmed quote
   becomes `source_unconfirmed`. Never count either as a delivery.

### Hold priced results

Use this containment option when a worker or cache can return a plausible price
without reliable terms. The founder owns the decision. Seek approval before any
live change. Test first on an isolated instance with billing and payment simulators.

1. Set the server-only `LEGIBILITY_HOLD_PRICED_RESULTS` to exactly `true` on
   each app instance. The default is unset for compatibility. Confirm `/api/health`
   returns 503 with `checks.priced_results` set to `held`. Verify a new lookup,
   a cache hit, a brief, a comparison, both MCP tools and the Founding test.
2. Expect `offer_unverified` on a held API result. No priced object, trusted
   allowance or x402 settlement should pass. Inspect usage, settlement and the
   dated production count. A saved report must not disclose the offer. A mixed
   comparison still counts once if it delivers another trusted product.
3. The worker can still run, incur cost, write cache rows and consume rate
   limits. Unpriced reads can still succeed. The hold covers product results
   with a price band. If the source, identity or unpriced facts are in doubt,
   suspend the affected service through the approved incident procedure.
4. Check [the original observation](./legibility-operations.md#check-a-product-observation)
   with the worker owner. Reconcile prior deliveries and charges separately.
   Confirm old cache entries and saved reports cannot reintroduce the failure.
   Require independent sign, currency and date controls on fresh and cached
   results, two clean cycles and founder approval before removing the hold.
   Keep it during rollback. An older version without this guard requires a
   separate stop on the affected traffic.

### Cache poisoned

A customer reports a wrong product, brand, model or price.

1. Locate the exact cache key and note the request ID, observation time and affected fields.
   Keep credentials, full URLs and product data out of incident messages.
2. Check for a takedown first. Preserve every flagged row. For an ordinary quote, obtain
   approval before expiring it or changing production. The private digest mapping survives expiry.
3. Reproduce the original terms against an authorised fixture. Since 23 December the worker
   [refuses unsafe terms](./legibility-operations.md#check-a-product-observation), and only the
   worker sees them. Hold any affected release until paired controls pass on the actual worker.
4. After an approved repair, verify the new observation and two repeat reads. Require the
   same identity and matching price, source and timestamp in the receipt and response.

### Takedown received

1. Check the request, the exact product URL or barcode, the source and the affected variants.
   Record the receipt time. A submitted request is still pending. The form keeps its random
   request ID in memory for retries with the same details. Refreshing, editing or switching
   tabs can open another case. Group those by reference and owner after verification. Never
   print the email or explanation in a public job. For a published homepage finding, check
   the affected observation, report and source policy before asking for a decision on a
   correction or removal. A product cache marker alone cannot retract a public finding.
2. Prepare the relevant markers for owner approval. For each exact key, set `takedown = true`
   or insert a flagged row for a page never cached. Preserve the marker. Confirm the data
   fields are empty, a late upsert cannot undo the flag and the next purge retains it.
3. Direct reads of marked keys must return `source_restricted` without contacting the worker.
   Check a known redirect to that destination before and after purge. Verify there
   is no worker dispatch and no billable event. See [missing citations](./legibility-operations.md#recover-a-missing-citation).
   Name discovery and intermediate redirects still need separate worker verification.
4. The founder owns the 24-hour response target. Obtain approval before contacting the
   requester or making live changes. Record the decision in `audit_log` and only then
   mark the request `resolved` or `rejected` as appropriate. The two daily reader checks
   remain red while a request is `pending`.
5. If the page's shop is in the shop record, prepare the `hidden_shops` row for the same
   approval ([when a shop asks us to stop](./shop-record.md#when-a-shop-asks-us-to-stop)).

### API key compromised

1. Revoke the key from the dashboard / set `revoked_at`.
2. Audit `usage_events` for the key; flag anomalies.
3. Email the owner the rotation steps (create new, then revoke old).

### Stripe webhook gap

The founder owns this queue. The inbound [handler](../src/routes/api/stripe/webhook.ts)
at `/api/stripe/webhook` receives Stripe events. Customer-facing outbound webhooks
are a separate, planned feature.

**Before an approved release.** Apply the [receipt migration](../supabase/migrations/20261222170000_billing_receipts.sql), [alert migration](../supabase/migrations/20261222171000_billing_alerts.sql)
and [checkout guard](../supabase/migrations/20261222190000_checkout_attempts.sql)
first. Check the live account capability and the destination in the correct environment.
Use separate sandbox and production signing secrets in the platform vault. Prefer a
restricted key allowing only the necessary Checkout session creation, retrieval and expiry,
Billing Portal session creation and subscription and invoice reads. Confirm the provider accepts the configured API
version and expands the latest invoice. Check applicable tax registration and
[Stripe Tax](https://docs.stripe.com/billing/taxes/collect-taxes) before collecting tax.
This release does not enable automatic tax or overage charging.

| Required event selection                                                                                                                                           | Effect                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout.session.completed`, `checkout.session.async_payment_succeeded`                                                                                           | An unpaid checkout waits. Confirm the subscription, owner, single price, billing period and current paid invoice before granting active access.    |
| `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.paused`, `customer.subscription.resumed`, `customer.subscription.deleted` | Recheck mutable state. A verified deletion ends access to that subscription only.                                                                  |
| `invoice.paid`, `invoice.payment_failed`                                                                                                                           | Retrieve the current invoice. Follow its subscription link even if checkout has not arrived. The confirmed subscription status sets the allowance. |
| `checkout.session.async_payment_failed`, `invoice.payment_action_required`, `charge.dispute.created`, `charge.refunded`, `radar.early_fraud_warning.created`       | Create one private review per event. No automatic refund, access change or outbound message.                                                       |

**Checkout handoff**

- The founder owns this path. In an approved cutover, stop previous checkout writers
  and resolve outstanding hosted links before reopening sales. Existing links do not
  have an attempt ID. A browser return, a timeout and an email match cannot close a
  checkout. Verify the account's [subscription limits](https://docs.stripe.com/payments/checkout/limit-subscriptions)
  and portal settings separately. Never change provider settings on the strength of a local run.
- Match the monthly USD amount, one licensed item, active plan and unique price ID.
  Confirm that the provider returns expanded line items. A different amount, owner,
  environment or incomplete pricing response withholds the link.
- Verify the included reads, paid overage in millionths of a dollar per read and
  per-minute request budget alongside the monthly amount. The product compares
  those terms at reservation and again before giving out a hosted link. Compare the
  public card, signed-in plan and `checkout_attempts.terms` against the database.
  A mismatch from an old tab must not open checkout. Refresh and review the latest
  offer. If an earlier link already exists, explicitly confirm replacement and verify
  the old session expired before using the new one.
- Treat any plan change as a coordinated cutover. The final check cannot withdraw
  a provider link a customer already received. Confirm old sessions are resolved
  and protect any previously agreed terms before changing a live plan. Review the
  [publication checks](./legibility-operations.md#check-a-public-claim) before reopening sales.
- When checkout has an email prefill, match it against the verified address returned by
  Auth for this session. After an address change, hold the old link. Ask for confirmation
  before replacing it. Check the provider returns `customer_email` on create and
  retrieval. An address cannot establish ownership. Check the user and attempt IDs.
- A service-only row in `checkout_attempts` holds the latest private reference.
  Retries reuse that attempt's [idempotency key](https://docs.stripe.com/api/idempotent_requests).
  With no stored session ID the app has released no link. Another plan can replace
  that unpublished attempt after two minutes. A same-plan attempt without an ID
  rotates after 23 hours. Late replies cannot attach to the new attempt.
- Once an ID is stored, read that session again. A switch needs explicit consent
  and [confirmed expiry](https://docs.stripe.com/api/checkout/sessions/expire).
  A completed session waits for a signed subscription update. A resubscription
  needs the exact prior subscription to be canceled. Never delete a row to bypass
  a failed lookup. Reconcile in Stripe and replay the original event when authorised.
- If checkout verification keeps failing, inspect the private row, provider status,
  subscription, displayed amount and current plan record together. Keep temporary
  [portal links](https://docs.stripe.com/customer-management/integrate-customer-portal)
  out of logs. Signing out stops a pending browser redirect. It cannot revoke a link
  already opened at Stripe. For rollback retain the guard and references, keep
  checkout paused and restore only a compatible version.
- Rehearse with `src/test/db/checkout-attempts.test.ts` and
  `src/lib/api/checkout.server.test.ts`. Include concurrent plan choices, a lost
  acknowledgement, cancellation and a stale tab in the approved sandbox test.

**When a payment or alert needs attention**

1. Inspect the endpoint delivery and the private `ops_alerts` queue. The existing
   [scheduled reader](./legibility-operations.md#triage-the-reader) reports the pending
   count. Open the referenced event privately in Stripe. Prioritise dispute deadlines,
   suspicious charges and paid customers without access. Do not paste payment records
   into a public workflow, issue or log.
2. Reconcile the event ID against `billing_receipts` or `ops_alerts.stripe_event_id`.
   Check customer, subscription, account, price, current invoice and the allowance in
   `entitlement_check` together. Check item-level periods and any legacy subscription
   period. An unrecognised price, multiple items, mixed owners or an inconsistent
   provider response requires investigation. A historical alert or receipt proves
   processing only. It cannot establish present entitlement.
3. A 400 on a legitimate event calls for verification of the original request bytes,
   destination secret, environment and server clock. A 413 exceeds the 1 MiB limit.
   A 5xx calls for checking secrets, provider availability and database access.
   [Delivery order is not guaranteed](https://docs.stripe.com/webhooks#event-ordering).
   If another event commits during a lookup, the handler can reread once within
   its 12-second budget. A failed delivery remains retryable by Stripe. Never
   manually create a charge to repair an absent receipt.
4. After correcting a verified cause, use one approved replay in the same environment
   if the provider has not already recovered it. Check for one receipt, one invoice,
   the correct billing screen and actual allowance. A duplicate must leave the grant
   unchanged. Mark a review delivered only after the owner has acknowledged and
   recorded the disposition. Escalate a second failure to the founder. Any refund,
   customer contact or policy exception needs separate approval.
5. For rollback, preserve receipts, subscriptions, invoices and the pending queue.
   Pause new checkout under change control if accurate fulfilment cannot be confirmed.
   Acknowledge no unknown write. Restore a reviewed compatible handler, then
   reconcile unsettled events against Stripe before resuming. Reverting app code
   cannot reverse a payment.

Use the signed offline route tests and `src/test/db/billing-receipts.test.ts`
before a sandbox rehearsal. Check duplicate and out-of-order delivery, payment
failure, recovery, cancellation and replacement. Neither a local simulation
nor a return URL proves a live payment.

### Growth export token (rotate or make it dedicated)

`GET /api/internal/growth/export` accepts one bearer token, held only as its hash
(`GROWTH_EXPORT_TOKEN_SHA256`). Today that hash is of the growth engine's Control Center bearer
(set in A4), and growth-legibility sends `LEGIBILITY_EXPORT_TOKEN` when it has one and that bearer
otherwise. So rotating the engine's Control Center bearer makes every export answer 401 until the
hash here is replaced in the same step. To give the export a token good for this route only:

1. Generate a random token of at least 32 bytes (for example `openssl rand -hex 32`).
2. Compute its lowercase hex SHA-256 (`printf %s "$TOKEN" | sha256sum`).
3. Set that hash as `GROWTH_EXPORT_TOKEN_SHA256` in Vercel, Production, and redeploy. This
   revokes the old token at once.
4. Add the token itself to growth-legibility as the `LEGIBILITY_EXPORT_TOKEN` secret.
5. Check: `curl -s -o /dev/null -w "%{http_code}" -H "authorization: Bearer $TOKEN"
"https://legibility.io/api/internal/growth/export?start=2026-10-26T00:00:00Z&end=2026-10-27T00:00:00Z"`
   returns 200, and the same call with a wrong token returns 401.

`EXPORT_ID_KEY` keys the export's opaque ids and the Founding 200 IP hash. Rotating it changes
every id the engine holds, resets the per-IP limits and breaks every practice street receipt
already shared, so only with Krish's yes. Unset, the export answers 503, the Founding 200 page
refuses every run and the practice street shuts.

### Open the Founding 200 page

The page (`/founding-200`) shows "paused" and refuses every run until both Turnstile keys exist.

1. In Cloudflare, create a Turnstile widget for the `legibility.io` hostname.
2. Set its site key as `TURNSTILE_SITE_KEY` and its secret as `TURNSTILE_SECRET_KEY` in Vercel,
   Production. The page also needs `EXPORT_ID_KEY` and the worker variables, which are set.
3. Redeploy, open `/founding-200`, and check the form shows the challenge and no longer says the
   test is paused. Run it once on a real product.

Turnstile refuses a run without a secret, with a bad token or after a network error.
`FOUNDING_LIMITS` in `src/lib/api/founding.ts` sets 5 runs per IP, 20 per product domain,
200 overall and $3 of estimated worker cost each UTC day. Changing a limit requires review.
Add $1 for each pending run to the sum of closed estimates for the day. A missing receipt
leaves the reservation in place. Follow [Reconcile a free test](./legibility-operations.md#reconcile-a-free-test).
The offer follows `FOUNDING_AUTO_TRIAL` (see the trial runbook below).

### Publish to the MCP Registry

The registry entry is `server.json` at the repository root (`io.legibility/mcp`). Publishing
proves control of legibility.io over HTTP, so no DNS change is needed. Check the publisher CLI's
syntax against the registry's current guide before running it.

1. Generate an ed25519 key pair on Krish's machine (for example
   `openssl genpkey -algorithm ed25519 -out registry.pem`). The private half never leaves it.
2. Take the raw public half in base64, 44 characters ending in `=`
   (`openssl pkey -in registry.pem -pubout -outform DER | tail -c 32 | base64`), and set it as
   `MCP_REGISTRY_AUTH_PUBLIC_KEY` in Vercel, Production. Redeploy.
3. Check `https://legibility.io/.well-known/mcp-registry-auth` returns
   `v=MCPv1; k=ed25519; p=` followed by that public half (it is 404 until set).
4. With the registry's publisher CLI, log in with HTTP domain auth for `legibility.io` using the
   private half, then publish from the repository root.
5. Each release, bump `SERVER_INFO.version` in `src/lib/api/mcp-tools.ts` and `version` in
   `server.json` together; the tests fail when they differ.

### Add an account to the internal list

List every account used by the founder, the growth engine, CI, directories, demos or smoke
tests before making test reads. All its keys, including previously revoked keys with historical
usage, are then excluded from the weekly external count. Reconcile membership with
the [independent inventory](./legibility-operations.md#reconcile-fixture-exclusions)
before relying on the figure.

1. Sign in as an admin. Open the internal list at `/dashboard/metrics`.
2. Enter an account ID or current sign-in address. Select `krish`, `engine`, `testbench`,
   `directory_test`, `registry`, `ci`, `demo` or `smoke` and choose Add. Repeating a
   class is a no-op. Choosing another class updates it.
3. Match the account and the refreshed weekly count. To record a separate key class,
   check the masked key, choose a class and select Save class. Use account class clears
   that override.
4. For removal, verify the account and confirm once. This clears dependent labels and
   may change prior weeks. If this was a mistake, use the account ID, prior class and
   key classifications from `internal_account.removed` in the restricted audit log to
   restore the exclusion. Reconcile affected reports and their dates.

Apply `20261222230000_admin_internal.sql` after the shared identity helper in the trial
migration. The transaction rechecks admin status, records changed labels and writes
the audit together. If confirmation is missing, check membership, key labels and
the audit before retrying. During a rollback pause edits until the page and database
functions match. Preserve the list and audit log.

### Review a waitlist request

In `/dashboard/waitlist`, check the sign-up address, site, request time and the time of
the linked finding. Approve, Reject and Move to pending update only the waitlist status.
Each new decision records its actor and the prior status. Approval stamps the current
operator and time. Moving away from approval clears that stamp. A trial and any email
require separate decisions.

Review a changed finding or status before acting again. After a lost response, compare
the current row with the matching `waitlist.*` audit entry. If the entry has disappeared
or the list is unavailable, stop until the record can be verified. The founder owns
reconciliation. Apply `20261222233000_admin_waitlist.sql` before switching this page.
During rollback pause decisions and preserve the row history and audit entries.

### Grant or end a trial

1. Sign in as an admin and open `/dashboard/waitlist`, the Trials tab.
2. Enter the account id or sign-in address, and optionally the allowance (default 5,000 reads),
   the days (at most 30), an invitation id from the growth engine and a cost fuse in cents (by
   default sized from the measured cost a call shown on the tab). An account gets one trial ever.
3. Review the cost limit before granting. A blank limit uses the displayed estimate.
   If the estimate changes, review the refreshed amount and decide again. The account
   lookup uses the current sign-in identity. If the address is ambiguous, verify the
   account ID before proceeding.
4. Check the trial row, including reads, total cost and UTC times. Failed calls may cost
   money without using a read. A paid plan takes priority. Free limits apply to an
   unpaid account after a trial ends or reaches a limit.
5. To end a trial, check the named account and choose Confirm end. This accounts for
   the one permitted trial. Cancel leaves the record unchanged.

Manual changes use the service-only functions in `20261222210000_trial_admin.sql`.
The decision and its audit entry commit together. If the response was lost, reload
the list and check the actual row and corresponding `trial.granted` or `trial.ended`
entry before retrying. A failed list read leaves the state unknown. A granted
trial cannot be undone by removing an audit record. Install the database change before
switching the application. On rollback, pause manual decisions until the wrapper and
application versions agree. Preserve recorded decisions and their audit entries.

`FOUNDING_AUTO_TRIAL=true` in Vercel gives every new Founding 200 key the default trial
automatically and switches the page's offer to say so; off by default. The trial was shipped with
the proposed defaults (5,000 reads, the clock from the grant, Free from day 30, automatic trials
off) under the A1 to A8 go-ahead; Krish may still change them.

### Check a changed address

Confirm the sign-in address directly with Auth when reading saved checks. Never
use a profile value or the address in an earlier token as the current address.
If verification fails, keep the history hidden until a retry succeeds. Test an
existing session after a confirmed change and confirm the current address on a
new checkout and on resumption. Keep both addresses out of logs.

Saved checks follow the address, including after an account has gone away. They
do not move automatically to a new address. Include this in a deletion review.
An open tab can still contain the previous response. Sign out on a shared device.

### Change the auth emails

The four branded Supabase auth emails are staged in `supabase/templates/`. Compare them with
the hosted configuration before relying on a match.

Before an approved release, verify the Supabase redirect allow list for each approved app origin.
The sign-in form uses only `/dashboard`, `/dashboard/keys`, `/dashboard/billing?plan=starter`
and `/dashboard/billing?plan=growth`. Founding access uses `/founding-200?entry=<entry ID>`.
Check both new and returning accounts, including an expired link and its replacement. A link may
open a review page. It must never create an API key or start a payment. If a destination falls
back to the site root, hold the release and check the configured URLs. Keep the allow list narrow.

| File                | Supabase field                          | Subject                           |
| ------------------- | --------------------------------------- | --------------------------------- |
| `magic-link.html`   | `mailer_templates_magic_link_content`   | Your Legibility sign-in link      |
| `confirmation.html` | `mailer_templates_confirmation_content` | Confirm your Legibility account   |
| `recovery.html`     | `mailer_templates_recovery_content`     | Reset your Legibility access      |
| `email-change.html` | `mailer_templates_email_change_content` | Confirm your new Legibility email |

1. Edit the file. Use token colours only: `src/test/brand-colours.test.ts` fails on any other hex.
2. Apply it with the Management API, `PATCH /v1/projects/{ref}/config/auth` with the field set to
   the file's contents, for the project named in `supabase/config.toml`. Or paste it into the
   dashboard, Authentication, Emails.
3. Read the auth config back and compare each field with its file.

The logo the files load, `public/email/legibility-logo-black.png`, is generated by
`scripts/build-brand-assets.ts` on the same white as the emails. Deploy a logo change before the
templates that depend on it.

The files changed to the black and white look on 25 December 2026. The hosted templates do not
change when the site deploys: they keep the earlier cream look, and keep loading
`public/email/legibility-logo.png`, until someone applies the four files with step 2. That step
changes a live service and needs Krish's yes. Leave the earlier logo file in place until step 3
has confirmed the switch, then remove it in a later change.

### Read the North Star number

`/dashboard/metrics` leads with it. In SQL, as the service role:
`select count(*) from northstar_weekly_keys();` for this ISO week, or pass any date in an earlier
week. Internal accounts are already left out. The result goes on the first line under "Where it is
right now" in `NOW.md`.

The dashboard receives one row from `admin_read_totals` even when adoption is zero.
If the week, row count or totals fail validation, keep the last verified report with its
date and retry. Cross-check the same UTC week against `production_readings(now())`
and the direct SQL above before accepting a change. A failed request or a capped
per-key response is an unknown reading. The eight-week account count, billable
volume and method mix answer separate questions. See the [data model](./data-model.md)
for their populations. The monthly signals and method report include internal traffic.

Apply `20261222220000_admin_metrics.sql` before switching the dashboard. A rollback to
the previous dashboard restores its per-row request limit. Until the two versions agree,
use the direct SQL above for a verified count. The migration stores no new observations.

## On-call

v1 default: the founder is on call. `/api/health`, the `ops_daily` / `ops_alerts` tables, Vercel
logs, and Supabase logs are the sources of truth until a status page exists.

## Observability

- **Health:** `/api/health` (worker reachability, billing and x402 configured).
- **North Star + monitoring:** `northstar_weekly_keys` (the North Star number: external keys with
  a trusted read this ISO week), `northstar_weekly` (weekly trusted reads per account),
  `trust_rate_by_method` (gate-pass rate by method, distinct from the golden precision metric),
  `golden_eval_runs` (precision at gate recorded pre-release), `ops_daily` / `ops_alerts`, and the
  admin metrics page `/dashboard/metrics`.
- **Vercel:** function logs and build logs for the app and the worker.
- **Supabase:** Postgres, PostgREST, and auth logs; `audit_log` table for sensitive actions.
- **Product analytics.** Google Analytics 4 and PostHog start only on `https://legibility.io`
  after the address and referrer checks in `src/lib/measurement.ts`. Local builds and previews
  skip both tags. App events repeat the check at dispatch in case the address changed.
  Unknown routes, unrecognised queries or fragments,
  private referrers and the standalone failure page can omit measurement. A sign-in can
  start it once the browser has removed credentials. Allow new public routes explicitly.
  Keep session recording and automatic element capture off. The local browser checks do
  not prove hosted project settings. `trackGrowth` sends `generate_lead`,
  `sign_up` and `test_run` with the invitation id and channel label only. Marking those three as
  key events is done in the GA admin. They are cross-checks; the export never reads them.

## Backups

Supabase manages Postgres backups. The `product_cache` is rebuildable from source and is not in the
disaster-recovery critical path. Do a restore drill before GA.

## Secret rotation

Full procedure and the current founder queue live in `docs/security-rotation.md`. In short:

- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`: rotate the webhook secret every 90 days; delete
  and replace the secret key now (the beta `sk_live` keys were pasted in chat and are exposed).
- Supabase service-role key of the old project (now CTRL's): it was exposed; resetting it is on
  the queue. The current project's key is rotated the same way: reset, update both Vercel projects,
  redeploy.
- `LEGIBILITY_EXTRACTOR_TOKEN`: rotate on suspected exposure; set on the worker first, then the
  app, so the fail-closed sequence never opens a gap.
- `GROWTH_EXPORT_TOKEN_SHA256`: replace the hash and the engine's token in the same step (see
  "Growth export token" above).
- `EXPORT_ID_KEY`: only with Krish's yes; it changes every export id, resets per-IP limits and
  breaks every practice street receipt already shared.
- `TURNSTILE_SECRET_KEY`: rotate in Cloudflare, set the new secret in Vercel, redeploy. Runs are
  refused in between, which is the intended failure.
- `X402_RECIPIENT`: only changes if the payee wallet changes.
- Customer API keys: customer-driven; admin can force-revoke.
- CI (gitleaks) blocks any secret from being committed in the first place.

---

Last reviewed: 2026-10-27.

## Cohort sweep incident

The Legibility operator owns the Monday 06:00 UTC GitHub Actions run in
`.github/workflows/sweep.yml`. On Thursday at 06:00 UTC the same workflow sweeps again only if
Monday's reading is missing or failed. Check its outcome and the newest `sweep_runs` row.
A failed job can occur before a run row exists. Treat a missing run, a run still running
after 20 minutes, a capped run or a latest complete run older than eight days as degraded.
Eight days allows one day beyond the weekly cadence. This is an operational threshold.

1. Read the failed step and its error annotation. More than 25% errors, timeouts and
   unread robots policies stop the sweep before writing. A single unread policy leaves that
   site inconclusive and its page is not requested. Check source
   availability and the runner network before attributing any change to a publisher.
2. Run `bun test scripts/sweep-offline.test.ts` locally. Its child processes replace fetch,
   use synthetic data and exercise a clean cycle, policy and timeout failures, recovery
   and replay. No credentials are needed.
3. Compare the last complete sweep's attempted count with the configured cohort. Check
   the latest observations separately. Unchanged content keeps its original observation
   date. A failed run may have inserted rows before the status write failed.
4. After fixing the cause and obtaining approval for live writes, rerun the workflow
   once. Confirm the run finished as `ok` with all targets attempted and reconcile the
   published index with `domain_latest`. Zero inserts can mean unchanged content.
   Stop and escalate to the repository owner if the retry fails. Do not loop or erase rows.
5. If a code change caused the failure, prepare a revert of that change on a local branch.
   Require the same offline check and review before release. Reverting code does not
   roll back data. Keep disputed observations out of reports pending reconciliation.

A red workflow is a visible failure signal. It does not prove anyone received an alert.
