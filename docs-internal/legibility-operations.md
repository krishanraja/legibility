# Scheduled readings and incident recovery

**The founder is on call.** Check pending takedowns first. The 24-hour clock starts when the
request arrives. If a job is missing, cancelled, late or red, check its individual steps and the
stored results. An Actions annotation or summary gives no assurance that a person saw it.

Check the deployed revision, migration ledger,
enabled schedules and last successful executions before relying on it. Get approval before
contacting sites, accessing production, writing data, publishing or replying to a requester.

## Which clock to check

All scheduled times below are UTC. Check Actions history and database job history separately.
A stopped schedule cannot report its own absence.

| When                        | What should happen                                                                                                                                                        | When to investigate                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Daily at 06:43 and 18:43    | [Production reader](../.github/workflows/production-readers.yml) refreshes two lines in [NOW.md](../NOW.md) and checks queues, daily totals, index, evaluation and plans. | Missing execution, any failed or unverified step, or a job exceeding seven minutes.                                                 |
| Monday at 06:00             | [Cohort sweep](../.github/workflows/sweep.yml) tests offline, checks all [20 homepages](../src/data/cohorts.json) and verifies the stored result.                         | No completion by 06:20, a failed or capped run, or an active job exceeding 20 minutes. Check for a delayed runner before any retry. |
| Thursday at 06:00           | The same workflow checks Monday's reading. If it is complete and matches the stored rows, the run ends without visiting a site. If it is missing or failed, it sweeps.    | A red run, or a sweep on a Thursday: Monday's reading was lost. A green run can mean skipped, so read its notice.                   |
| Daily at 06:10              | `legibility-ops-daily` rolls up the previous day and checks the seven-day floor.                                                                                          | No successful cron result, missing `ops_daily` row, or an open alert. Check the database time zone.                                 |
| Every 30 minutes by default | `legibility-cache-purge` removes expired ordinary rows and clears content from flagged ones.                                                                              | Job failure, overdue purge, retained flagged content or a missing takedown marker. Check the installed schedule.                    |

The reader's `--sweep` check looks for a complete run finishing at or after Monday 06:00,
allowing until 06:20 before advancing the deadline. The first regular check is at 06:43.
Both daily checks now fall after the database report and the Monday deadline. Delays in
Actions or a stopped workflow can prevent either check from reaching a person.
A missed sweep can therefore trigger an alert while the previous reading still qualifies for
publication. The Thursday run closes that alert when its reading is complete. The watchdog checks the database. Verify the rendered page separately.

## Triage the reader

1. **Check all queues even if publication failed.** `--waiting` requests exact counts for
   pending `takedown_requests` and `ops_alerts` with `delivered = false`. It also checks
   `x402_pending` and pending `founding_runs` older than two minutes. Follow the
   [payment](#reconcile-a-payment) or [free test](#reconcile-a-free-test) procedure.
   Any positive or unverified count needs attention. If a step was
   skipped or timed out, inspect each queue through an approved private session.
2. **Handle the oldest request first.** Follow [Takedown received](./ops.md#takedown-received).
   Preserve each URL's flagged row. Verify the marker survives purge and the worker honours it
   before closing the incident. Escalate any read of a flagged page or inability to check the
   marker immediately. Record the decision in the audit log and answer within 24 hours.
3. **Investigate a trust-floor alert.** With at least ten calls, a trailing seven-day billable
   share rounded to four decimals below 0.60 triggers a daily alert. Check the [kill criteria](../docs/KILL-CRITERIA.md),
   usage timestamps and upstream errors. This calculation includes internal traffic. Check for
   future-dated rows when investigating earlier results. Before `20261222150000`, they could
   create or hide an alert. Mark an alert delivered only after dealing with it.
4. **Check publication independently.** A later failed queue or watchdog step can follow a
   successful push. Verify the two dated records against the published revision on `main`.
   A repeat can leave the file unchanged. For a rejected push or concurrent edit, reconcile
   the latest revision before one approved retry. Never force-push a metric.
5. **Check the watchdog outcome.** The queue and watchdog steps can run after a measurement
   or push failure. Cancellation, a hard timeout or failed runtime setup can leave checks
   unfinished. A missing result remains unverified. Follow the [sweep incident procedure](./ops.md#cohort-sweep-incident).

### Verify yesterday’s rollup

Use `node scripts/production-readers.mjs --daily` in the approved environment. The
reader compares one `ops_daily` row with two count-only requests for the same UTC
day. It checks all calls and billable calls, including internal activity. A genuine
empty day has zero calls and no trust rate. A missing row, an early or future report,
a partial read or a mismatch fails this step. The command is read-only.

1. Confirm the expected date. Before 06:10 UTC the latest due report covers the day
   before yesterday. At 06:10 the date advances to yesterday. Both 06:43 and 18:43
   check that same day. If a check overlaps a running job, confirm completion before
   investigating a missing row.
2. Inspect the database job history and the stored `computed_at`. Reconcile any late
   events or deletions against the usage ledger. The requests can see different snapshots.
   A mismatch calls for a fresh comparison. Preserve evidence of the earlier result.
3. After approval, replay `compute_ops_daily` once for that completed date only. Recheck
   the row and the two counts. Review the floor separately. Replaying `check_kill_floor()`
   evaluates the current seven days and cannot recreate a historic alert.
4. Confirm the next scheduled execution. A matching row proves the numbers for one day.
   It cannot distinguish a manual replay from cron or rule out earlier missed days.

### Reconcile the numbers

The [reader](../scripts/production-readers.mjs) gives each invocation one 20-second request
budget. Its measurement calls `public.production_readings(_as_of)` once. Expect exactly one
row with the requested instant, both UTC Mondays and consistent integer counts. A missing or
truncated response, future instant, duplicate record, missing target or contradictory count
halts the refresh. Keep the last verified date visible. Never substitute zero for a failed read.

- The current ISO week starts Monday at 00:00 UTC. Count distinct external keys and distinct
  owning accounts with an eligible read through the requested instant. The previous week's key
  count ends just before this Monday. A replacement key can increase keys without adding a builder.
- An eligible event has HTTP 200, a recognised API or MCP path, a returned product, confidence
  from 0.7 through 1 and a valid calibration label. Match both key and owner. Exclude accounts
  and keys marked internal at query time. A new exclusion can change a historical result.
  Revoking a key preserves its earlier activity.
- The cache share uses all eligible reads in the preceding 720 hours, including both boundaries.
  Count calls with a recorded cache hit and complete worker estimates totalling at least
  zero and less than $0.0005. A comparison with one hit and one fresh item counts once in
  Usage under calls with a hit. It qualifies here only if `meta.worker_cost_complete` is
  the boolean `true` and the sum is below the threshold. A lost estimate or an older
  comparison without that evidence stays in the denominator. Earlier successful single
  reads retain their one reported cost. With no eligible reads the share is unmeasured.
  A verified zero count is valid. The share measures reported costs, not supplier invoices.
- Check both targets in the [North Star ladder](../docs/NORTH_STAR.md). U1 starts at 100%,
  U2 at 75% and U3 at 40%. Below 40% is U4 unless the prior week also fell below 40%, which
  makes it U5. The current ladder ends on 2027-03-29. Only Krish changes it.

### Reconcile fixture exclusions

The admin list tells the reader which accounts to exclude. A valid call from an
unlabelled test account can otherwise look identical to a customer call. Keep a
separate, private inventory of the accounts used by the founder, engine, testbench,
directory reviewers, registry, CI, demos and smoke tests. Use dedicated accounts for
this work. Include revoked keys’ owners when their history should still be internal.

1. Before a test call, follow [Add an account to the internal list](./ops.md#add-an-account-to-the-internal-list).
   Match each provisioning record to its account and check the key owner. Keep classes
   and key overrides in the private audit. The verification below checks membership.
2. From the independently reviewed inventory, provide one account UUID per line with
   no header. Use a private terminal with logging disabled. Run
   `node scripts/production-readers.mjs --roster-digest < "$PRIVATE_ROSTER"`.
   This command needs no credentials or network. It rejects empty lists, invalid
   IDs and duplicates. Keep the input and output out of source control and messages.
3. With approval, supply the result as `LEGIBILITY_INTERNAL_ROSTER_SHA256` for the
   existing scheduled reader. The service compares it with the exact account set
   used for both UTC weeks and cache share in a single database snapshot.
   A mismatch or unavailable count stops the update. The other incident checks
   can still run. No account IDs or digests are written to the published records.
4. When the list changes, reconcile both additions and removals against provisioning
   and the admin audit. Confirm the source of the discrepancy before authorising a
   new digest or correcting a label. Never use a copy of the database list as its own
   independent check. Recompute affected periods and log corrections privately.

The first unconfigured reading reports that the labels lack independent verification.
After a verified reading, a missing setting blocks the next update. The reader depends
on the previous dated state line for that safeguard. Keep it intact across rollbacks.
An account missing from both lists can still be counted. Even a match cannot prove
that a customer key represents a deployed production agent.

## Handle a public request limit

A visitor can try ten homepage checks, five saves or three takedown requests per
rolling minute on one instance. MCP checks at most 60 presented payments per minute
per address before verification. Each endpoint counts attempts separately, including
its own refusals. Authenticated key limits come from the database.

- For HTTP 429, wait the full `Retry-After` interval in seconds before one retry.
  A refusal extends a busy window. Preserve the email, signed check or removal
  request ID. A refused payment verification did not request settlement.
- Each endpoint remembers up to 5,000 address windows on one instance. At capacity
  it can still check known addresses. It returns 503 and the earliest available
  retry time for an unknown address. A retry can still meet a busy service. Log
  the status and interval, leave private payloads out and investigate persistent
  saturation with the hosting owner. A 503 without a retry hint can have another
  cause. Verify the storage or payment receipt before resubmitting.
- Proxy headers, shared IPs, cold starts and multiple instances all affect these
  limits. Check the proxy settings and aggregate volume before drawing conclusions
  about individual visitors. These counters measure neither customers nor adoption.

## Reconcile a free test

**The founder owns unresolved tests.** The two-minute grace period excludes normal work.
The twice-daily queue check can take nearly twelve hours to surface a stop. A failed or
missing check leaves the count unknown. Look for a cluster as soon as a builder reports
a persistent wait.

1. Through an approved private session, check the age, UTC day and status of the affected
   rows. Keep hashes, URLs and identifiers out of public logs. For today's allowance, add
   the closed estimates to $1 for each pending run. A new test needs room for the maximum
   $1 estimate. Other active tests may finish and release room. Once closed estimates
   exceed $2, even a cheap test must wait for the next UTC day under the $3 limit.
2. A lost start reply prevents dispatch. The server can close its own attempt at zero
   before dispatch. After dispatch, a missing or invalid estimate must remain pending.
   Check database availability and the worker's independent receipt. Never infer zero from
   the placeholder or re-run extraction to reconstruct a charge. This limits accepted
   estimates. Actual vendor spend still needs independent reconciliation.
3. The server checks the saved status and cost before releasing a report, retrying only a
   still-pending completion once. If a reply was lost, look for a completed row before
   taking action. With approval for the exact change, close only a confirmed pending
   attempt through `complete_founding_run` using its verified status and estimate.
   Without proof, leave it open, escalate to the worker owner and keep the test paused
   if the provider's costs cannot be bounded. Yesterday's rows remain visible to the
   reader, even after the daily limit resets.
4. Check the receipt again, observe `--waiting` twice and confirm the next scheduled
   check. Preserve historical rows. A confirmed worker result and the later save of a
   visitor's report are separate. Never manufacture an entry or count a sign-up.

## Reconcile a payment

The founder owns unresolved payments. Leave pay per call off during rollout. If an
agent reports a missing product or receipt, investigate immediately. The scheduled
reader is a backstop and can take up to the next run to report an incident.

1. Distinguish the routes. Check [Stripe receipts](./ops.md#runbooks) separately.
   An x402 verification outage occurs before dispatch. HTTP 409 (`-32090`), HTTP 503
   (`-32091`) and lost replies require reconciliation. Never ask for a signed header,
   wallet secret or new payment. Never replay settlement to learn its outcome.
2. In an authorised private session, compare the dispatch time, network, tool and
   amount in `x402_pending` with the provider's receipt. Check the ledger by payment
   ID. Do not infer settlement from a 200 response alone. A reservation can exist even
   if the app never received permission to dispatch. Time and amount alone cannot
   identify one of several similar payments.
3. If evidence is missing or ambiguous, keep the reservation. Escalate for provider
   review. The export for the affected window stays unavailable. With conclusive
   evidence and explicit write approval, use the nine-argument `record_x402_settlement`
   with the original dispatch ID and matching stored values. Record a verified
   settlement or a confirmed failure. A different attempt cannot close this record.
   Keep the evidence reference in the private incident record.
4. Verify one matching ledger row and no outstanding reservation. Check `--waiting`,
   then read back the affected export twice. If the proof confirmed success but the
   product never arrived, resolve the missing delivery with the founder before
   closing the case. Do not bill a replacement automatically.

## Check a product observation

1. Capture the request ID, tool, observation time, cache flag, affected field and
   confidence label. Use an approved private context. Never paste a key or a signed link
   into a ticket. Check source permission and takedown state before any further read.
2. Use the original `as_of`. The [worker](https://github.com/krishanraja/legibility-worker/pull/15)
   limits priced cache hits to less than one hour and refreshes unmarked prices. Unpriced
   entries can be reused for up to seven days. The worker returns no product when an offer has a
   zero or negative amount, a start in the future, an end within the hour or already past, or
   mixed or conflicting currencies. It cannot see a term the page does not publish. The [API validator](../src/lib/api/worker-result.ts)
   rejects a future observation, inconsistent timestamps and age at or above 168 hours.
   The [database check](../supabase/migrations/20261222140000_cache_identity.sql) also
   checks the current row and its expiry. The purge is housekeeping. It does not fetch
   pages or renew a quote.
3. Compare the age with the caller's tolerance. For a one-hour tolerance, stop using
   price or availability when the observation reaches 60 minutes. Withhold a conclusion
   if seller, item, variant, currency, offer dates or stock remain uncertain. A new call
   can count against the allowance and still deliver the same observation. Never loop
   or change a URL to force freshness.
4. For a wrong result, follow [Cache poisoned](./ops.md#cache-poisoned). The founder owns
   the incident. Check affected variants and hand the original fixture to the worker
   owner through an approved channel. Known failure classes include lost offer dates,
   price signs and currency conflicts. Reverting an API build cannot recover discarded
   source terms. Paired controls passed on worker `7dfbb85` with synthetic pages before the
   [23 December release](#evidence-from-23-december). Repeat them after any change to offers or
   the cache. No scheduled check here verifies product prices.

### Recover a missing citation

A cached URL result needs its original destination. `source_restricted` stops the
read, including a known redirect to a withdrawn page. Check both keys privately.
A new redirect, intermediate hop or name search can still contact another site
before the app learns its destination. Require worker-side enforcement before
claiming complete access control.

For `source_unconfirmed`, the founder on call checks database availability, exact
identity, expiry, the original citation and permission. A service outage, an
unverified row or contradictory source evidence can give this result. Confirm
there is no billable read before offering a replacement. Keep the disputed
observation out of reports. A saved report can only recheck its existing evidence.

- A validated fresh response can supply a missing binding while its clock and
  facts still match. Only a later live hit on a matching, unbound quote at least
  90 seconds old can end its remaining cache lifetime. That hit returns no product.
- The next ordinary authorised call can fetch a new observation. It can incur a
  charge. Never replay a paid call automatically. Check the new observation time,
  identity, permitted final page and two repeat reads in an isolated environment.
- For repeated failures, stop and preserve the marker, digests and usage receipts.
  Escalate to the worker owner. A rollback must keep the destination check or
  suspend the affected path. Never manufacture a citation to reopen a quote.

## Reconcile the public index

The sweep measures structured markup on ten retail and ten news homepages. Its freshness
clock says nothing about the price, availability or freshness of a product.

1. Inspect the failed step. The [writer](../scripts/sweep.ts) identifies itself, checks robots
   permission before each page and redirect, and skips disallowed paths. If it cannot read or
   use a site's policy, it does not request the page and records that site as inconclusive.
   Each target gets 15 seconds including policy and redirects. Bodies
   above 2,000,000 decompressed bytes are incomplete. A 401, 403 or 429 can take another
   20 seconds to check at the final permitted URL. The homepage reader connects to
   addresses it validated, preserving the hostname for HTTP and certificate checks.
   The sweep only confirms refusals when a separate client repeats the refusal directly
   at that address. A proxy, missing client or failed confirmation leaves it inconclusive.
   The independent product worker owns its own connections. Never bypass a refusal.
2. Check source access and runner egress. Zero observations or more than 25% errors, timeouts
   and unread policies stop before database writes. Five of twenty can be inconclusive. Six stop the run.
   The limits are 250 items and $5. The script records $0 per plain fetch.
3. Inspect `sweep_runs` newest by `started_at`, including running rows. The writer opens a run
   after collection, so an early failure can leave the prior result visible. A lost insert
   acknowledgement can leave rows in a failed run. The CLI reads the final run back once
   even if the completion acknowledgement was lost. Reconcile its ID, status, times, cohorts,
   counts and spend before acting. Never delete observations or relabel a failed run.
   If an interrupted run is still marked running, verify the writer has stopped and allow
   its 20-minute execution limit to pass from the recorded start before the supervised
   retry. A new run starting inside that window cannot certify a consistent snapshot.
   A database write conflict (55P03) or a rejected run (55000) requires reconciliation.
   Do not force a second writer or change timestamps. Only the newest open run can
   add observations or finish. A successful recording phase must fit within 20 minutes.
4. Require the newest run to be `ok`. Compare `domain_latest` with the full configuration.
   Check both cohorts, each target exactly once and matching totals. A changed row uses the
   run start time. Unchanged sites keep their earlier observation dates. A clean run can
   insert zero rows. A single-cohort run cannot restore the index.
   The [homepage reader](../src/lib/api/readability.ts) has six possible failure
   reasons. The database also knows `low_confidence` and `not_a_product`. Either
   product code invalidates a homepage result even if every total agrees.
   Inspect the writer, retain the original evidence and rerun the full check
   after correcting the source. Never convert a product code into a site
   diagnosis. A saved history page with this conflict should show a retry.
   A readable page can still have a broken JSON-LD block. The checker counts
   usable signals and records the first separate JSON-LD problem in `detail`.
   A warning or repair changes the observation even when the public total
   stays the same. An unchanged retry cannot fix a bad record. Refer that record to the
   service owner for review before considering an authorised repair.
5. Compare the server-rendered `/readability` page and its dated JSON-LD with the stored results.
   The [publication check](../src/lib/api/index-freshness.ts) uses the completion time. Exactly
   eight days still qualifies. Older results are `stale`. Verified empty history and view are
   `empty`. Running, failed, inconsistent or unreadable data are `unavailable`. The server
   checks run history on both sides of the view read within six seconds. A detected overlap
   or change during that read also withholds the figures. Only `current` publishes figures.
6. Test a page left open. The server sends the remaining lifetime as a duration. The page
   hides the figures and Dataset at the earliest possible expiry and checks once after
   the response time plus that duration. On resume it checks for a missed timer. A failed
   check leaves a retry link. Share descriptions stay independent of changing counts.
   A static copy or a page without JavaScript requires a fresh request.

The eight-day ceiling allows one weekly interval and one day to recover. For a run finishing
Monday at 06:00 UTC, the next Monday's 06:43 check leaves 23 hours and 17 minutes before
Tuesday at 06:00. If that check never starts, 18:43 leaves 11 hours and 17 minutes.
These figures assume an on-time start. Inspect the queues and job history independently
during any schedule change. Switching from 05:43 and 17:43 can leave a one-time 13-hour
gap. Verify both runs and the oldest open request. A missed sweep needs attention even
when the prior result qualifies. Do not extend publication to suit a late job.

## Check a public claim

The founder owns release decisions. Compare the product cards and the evaluation with the
approved database using `bun scripts/sync-plans.ts --check` and
`bun scripts/sync-calibration.ts --check`. The commands read the configured project.
Each uses one 20-second deadline and cannot rewrite a file in check mode. The scheduled
reader and CI run these comparisons. A fork with no database secret can only run the
offline checks. A skipped comparison provides no evidence of agreement.

1. On a failed comparison, keep the last verified files. Check project, credentials,
   HTTP status and exact row count. Retry once after recovery. A new value requires review.
   Neither script approves publishing, grants access, changes a price or verifies Stripe.
2. For pricing, compare each active ID, monthly price, included allowance, paid overage
   and per-minute limit with the page, billing and docs. Free still stops at the quota.
   The legacy overage column on Free is unused. Growth uses a fraction of a cent.
   A changed allowance with unchanged copy is a failed check. Hold purchase of a disputed plan.
3. For calibration, check the latest row by UTC creation time and ID. Reject training data,
   missing fields, impossible dates, future times and inconsistent rates. Preserve the
   [archived record](./api.md#coverage) as history. Confirm a fresh test against its source
   labels, definition of a match, sample, accepted count and worker version. Store it under
   a new ID. Never overwrite the reconstructed row to make the check pass.
4. After approval of the facts, run the relevant command without `--check` to regenerate
   one local file. Review the diff, repeat the comparison twice and inspect the rendered
   page, its FAQ, the admin reading and the price or sample shown. Roll back a draft by
   restoring the last verified artifact and compatible code together. Never change the
   database to fit a stale file.

## Release decision

**Released on 23 December 2026.** Main deploys automatically. Record the candidate commit, worker revision,
independent test report and database evidence together. For each coordinated release, clear the following checks before merging.

| Gate            | Evidence required                                                                                                                                                                                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application     | Green PR checks, review and a signed-in recheck on the candidate. Verify saved evidence stays with the correct account and host.                                                                                                                                                                                              |
| Independent QA  | Run all four scenarios with the request ID from the seeded read. Confirm the owner can see the outcome and verify LEG-001 and LEG-002 at the candidate revision.                                                                                                                                                              |
| Offer integrity | Run paired valid and invalid offers through the worker and cache. Preserve the original sign, currency and validity window. Verify expired, future, negative and conflicting offers produce no actionable price or debit. Verify valid controls still work. Holding every price degrades health and fails the valid controls. |
| Database        | Verify project access, live ledger, restore point, rehearsal and drain plan. Compare the live versions with the reviewed SQL files. A migration on main can still be pending in production.                                                                                                                                   |

Keep traffic paused while verifying grants, schema reload and withdrawals. Merge
only after the database checks pass. Reconcile queued work. On a mismatch keep the
affected path closed and follow [rollback](#offline-rehearsal-and-rollback).

### Evidence from 23 December

- Application code at `c2cd2ad` passed GitHub verification, including calibration and plan
  checks. Neither check reads the migration ledger or proves a backup exists.
- [QA change](https://github.com/krishanraja/software-qa/pull/31) at `604be73` records
  the fixing revision. All four scenarios passed locally. The rerun
  `legibility-pr-20261223T214601Z` passed the evidence and registry checks. The harness
  warned that its firewall was absent. The outer network namespace had loopback only.
- Worker code at `7dfbb85` passed 131 tests. With synthetic pages and cache storage, the
  HTTP handler and app meter accepted four valid offers twice each, including cache hits.
  Both attempts for each negative, future, expired and mixed-currency case returned no
  product and were nonbillable. These checks did not settle a payment.
- The production ledger had 27 versions. The application branch added 23 files and
  one earlier migration was pending. The 27-to-51 upgrade passed twice on restored
  synthetic data. A duplicate active key stopped the test without revoking either key.
- After verifying a completed backup and draining traffic, the operator applied all 24
  versions together. The ledger matched all 51 files. Service grants, the API schema
  and the entitlement request header passed checks before traffic resumed.
- [App #115](https://github.com/krishanraja/legibility/pull/115) merged at `a19aa28`.
  [Worker #15](https://github.com/krishanraja/legibility-worker/pull/15) merged at
  `d9c55be`. Both production health probes returned 200. The unauthenticated read
  returned 401. The merged application passed the four database scenarios again.

### Public index incident, 23 December

The [production reader](https://github.com/krishanraja/legibility/actions/runs/51451774925)
refreshed the production counts but failed its independent index check. The 21 December
run reported seven readable sites and eight blocked. The stored view had eight readable
and seven blocked. The [single recovery sweep](https://github.com/krishanraja/legibility/actions/runs/51452007967)
stopped before writing because it could not verify robots.txt for zara.com.
Keep the figures withheld. The founder owns the [sweep incident](./ops.md#cohort-sweep-incident).

The cause was found on 27 December. The sweep logs from 28 September to 21 December show
one news site read once, on 16 November, and blocked every week before and after. The
writer then in use dropped a result it had stored before, so the return to blocked was never
saved and the view kept the reading of 16 November. The check only began to compare the view
with the run on 23 December, which is why it had not failed earlier. The writer has stored
such returns since 22 December, but no sweep has finished since. One site that refused its
robots.txt stopped the recovery sweep, and two sites refused theirs on 27 December. The sweep
now records such a site as inconclusive, so the next complete run can store the missing result.
Do not change the historical counts. At the next authorised complete sweep, compare
the run, all 20 latest rows and the public page, then verify the independent reader.

### Resume traffic after a coordinated release

Pausing a Vercel project also blocks automatic production builds. If this happens,
keep an explicit maintenance response on the public app while resuming builds.
Deploy the reviewed worker first. Check the production aliases against the intended
commits, including any automated documentation fold. Check health and rejection of
unauthenticated reads before removing maintenance. Restore the previous schedules
and verify the production reader. A successful deployment cannot clear a stale index.

## Before deployment

Follow [Deploy](./ops.md#deploy). Use reviewed code on `main` and verify the exact project in
[Supabase config](../supabase/config.toml). The previous project belongs to CTRL. Keep
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` scoped to the steps that need them. The sweep
needs repository read access. The reader needs repository write access to publish aggregates.
Keep raw tables, index views and the reading RPC behind the server. Never log credentials,
account or key IDs, requester details or raw database errors.

First verify a recent backup and rehearse on a disposable copy with existing keys,
checks, withdrawals and receipts. Check the actual ledger and resolve any preflight conflict
before changing it. Drain in-flight requests and pause public writes, reads that can start
work, checkout, settlement and scheduled writers across all instances. Keep the payment
queue under observation. Apply pending [migrations](../supabase/migrations/) in ledger order
before releasing dependent code. Verify the PostgREST schema reload before reopening traffic.

- `20261222010000` needs the existing named purge job. It preserves its schedule, retains
  takedown markers and closes direct public access to both index views.
- Before `20261222100000`, count accounts with more than one active key in an approved
  read-only session. Stop on a nonzero result and refer the conflict to the owner. The unique
  index cannot choose which key to revoke. Widening confidence preserves existing values
  but cannot recover digits lost to earlier rounding.

```sql
SELECT count(*) AS accounts_to_reconcile
FROM (
  SELECT 1 FROM public.api_keys
  WHERE revoked_at IS NULL
  GROUP BY user_id HAVING count(*) > 1
) AS conflicts;
```

- `20261222130000` depends on the trusted-read predicate in `20261222100000`. Verify that only
  the service role among application roles can call the aggregate. Apply the matching
  reader and aggregate with the account digest together. A different result shape
  fails validation. A 90-second reservation
  from `20261222110000` is separate from a confirmed usage event.
- `20261222120000` requires an owned, successful trusted receipt for a new outcome. Historical
  unverified reports retain a null usage ID. A retry of the same observation returns 202 via
  the API. Do not refile a conflicting report. `20261222123000` filters new attribution
  values and the app rechecks past fields on export. Existing stored values are untouched.
- Check the separate homepage save and cache identity dependencies in `20261222090000` and
  `20261222140000`. Apply `20261222200000` after identity and before the matching
  app. The new service-only RPC requires the private identity schema. Confirm a known
  alias is blocked before and after purge. Check the extraction worker independently.
- `20261222150000` limits the daily floor to events through the time of the check. Verify the
  existing schedule and function permissions. A transaction lock serialises overlapping
  floor checks. `20261222150100` pins the function to UTC so the scheduled job and a manual
  replay agree on the alert day. Previous alert rows stay in place.
- Apply `20261222160000` while no writer is active. Confirm the last run has finished or
  is abandoned. The [writer guard](../supabase/migrations/20261222160000_sweep_writer.sql)
  serialises the short write transactions. It leaves earlier rows intact, including
  interrupted runs. Verify the job timeout, the reader and the guard all use 20 minutes.
  If a rollback is needed, pause writers under change control. Keep the public check
  withheld until a compatible writer and guard have recorded one complete verified run.

- Review `20261222170000`, `20261222171000` and `20261222190000` with the
  [billing runbook](./ops.md#stripe-webhook-gap). Use the six-argument
  `checkout_attempt` function including `_terms` and the matching client and server.
  Confirm an earlier five-argument variant cannot be used. Verify included reads,
  overage and request budget on fresh, resumed and replaced checkouts. Confirm older
  hosted links have expired or completed, with payments reconciled, before enabling
  new checkout.
  Apply [the dispatch migration](../supabase/migrations/20261222180000_x402_dispatch.sql)
  before the new app and queue reader. Verify service-only access and the PostgREST schema
  reload. For rollback, keep settlement off on every instance, preserve pending rows and
  both recording functions, and keep the reader checking outstanding payments.

- Apply `20261222234000` before comparing weekly accounts or replaying a completed
  day. Confirm a UTC Monday boundary, empty week, correctly censored return rate and
  an identical daily row from two session time zones. Earlier reports may include future
  activity or reflect the caller’s time zone. Retain them for reconciliation.

- Apply `20261223010000` before the updated free test. Confirm that both claim signatures
  remain service-only and PostgREST recognises the server-supplied attempt id. Rehearse
  concurrent admissions in a disposable database. For rollback, keep the test paused,
  the queue check in place and the new ledger rules intact. The six-argument signature
  still handles the previous app. Older versions may record missing estimates as zero,
  so keep admission closed until a compatible server is verified.

- Apply `20261223020000` before resuming homepage saves. Pause capture on older
  instances while deploying and refresh the PostgREST schema. Confirm the service can
  insert new checks through `save_domain_check` but cannot update old evidence. An old
  tab must run a new check. Its unverified result should return 400 without changing
  history or sending mail. Check a fresh save and its replay against a local sink.
  Version 2 inspects markup. Older checks stay unversioned, even if their text matches
  a new observation. A missing historical email receipt does not establish delivery
  or failure. Never backfill one or schedule a resend on that basis. On rollback keep
  saves paused until a compatible version passes those checks.

- `20261223023000` blocks older keyed readers before worker dispatch. The app's service
  client sends `x-legibility-meter: receipts-v1` to PostgREST. Confirm the gateway preserves
  this header on entitlement, reservation and usage requests. It identifies a compatible
  version. It carries no authority. Check any other server that calls the entitlement RPC.
  Leave direct SQL reconciliation available to approved operators. Keep the new private
  schema outside the exposed schema list.

  In a disposable stack replay one key and operation across versions. The new app must
  report `read_recorded` without dispatching again. The previous app should return 503
  before dispatch on a keyed REST or MCP request. If a current instance starts returning
  503, check for `P0105` and verify that the gateway forwards the marker. Do not add the
  marker at a proxy, which would admit an incompatible version. An already running request
  may have passed admission. Drain it before switching versions.

  For rollback, keep public traffic paused until a compatible build passes the same
  rehearsal. Preserve reservations, usage, delivery and settlement receipts, outstanding
  incidents, evidence and removal markers. Do not reverse migrations or drop the private
  schema. The keyed guard does not cover pay per call, free tests or the old public checker.
  A whole-app rollback to a pre-receipt version is unsafe.

## Offline rehearsal and rollback

CI runs the offline reader and sweep tests on pull requests. The scheduled
workflows also run their own preflights. A passing test does not establish
that a schedule fired, an alert arrived or a production reading is current.

From the repository root with dependencies already installed, run the following without
credentials. These tests use fixtures and disposable local databases. They make no production
writes and contact no publishers.

```sh
bun test scripts/sweep-offline.test.ts scripts/published-facts.test.ts
node --test scripts/production-readers.test.mjs
./node_modules/.bin/vitest run --maxWorkers=1 \
  src/lib/api/index-freshness.test.ts src/test/db/production-readings.test.ts \
  src/test/db/index-and-takedowns.test.ts src/test/db/daily-floor-window.test.ts \
  src/test/db/sweep-writer.test.ts src/test/db/founding.test.ts \
  src/integrations/supabase/founding-runs.server.test.ts
```

The sweep's `--json` still contacts live sites. The reader's `--waiting` and `--sweep` read
the configured database. Its default mode edits `NOW.md`, which the workflow can push.

After fixing the cause and reconciling partial writes, make one approved, supervised retry.
Avoid overlapping the scheduled job. Verify each affected result above. If the retry fails,
stop and escalate to the repository owner. Keep disputed figures out of reports.

For a regression, prepare and test a local revert to the last reviewed compatible revision.
Review the workflow, app and worker separately. An approved app rollback does not revert
Actions or database writes. Preserve receipts, observations, takedown markers and restricted
grants. Reconcile the ledger and prepare a reviewed forward repair for any data issue.
