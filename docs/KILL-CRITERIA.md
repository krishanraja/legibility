# Legibility: kill criteria for the product API

> **What this covers.** These bars were set for the product API. Since 29 December 2026 the North
> Star is paid evidence-record subscriptions ([`NORTH_STAR.md`](NORTH_STAR.md)). No kill criteria
> have been set for that. Do not read a figure here as progress towards it.

This decision record sets the bar for the private beta. The weekly account series,
the weekly key count and the daily operations report answer different questions.
Use the [operations guide](../docs-internal/legibility-operations.md#reconcile-the-numbers)
to verify the period, data and internal labels before interpreting a result.

## Kill metric

The older weekly count of production agents making trusted reads is measured by
`northstar_weekly_keys()`: external keys with at least one trusted read through the API or MCP in the
ISO week. It was the North Star until 29 December 2026 and is now a parked measure. The kill metric
below is a different, looser measure.

**Weekly count of billable reads per active account.** An account is active if it made at least
one call that week. Include callers whose billable count was zero. `northstar_weekly` counts
usage events marked billable for each external account. Today that flag records a returned
product at or above the **0.7 trust gate**. It does not confirm an invoice or guarantee the
accuracy of a particular product, field or offer.

Label internal accounts before their first call. These include the founder, growth engine,
testbench, directory reviewers, registry, CI, demo and smoke accounts. The weekly series use
the current internal list. An unlabelled test account can inflate both. Reconcile changes
before comparing saved figures with a new query.

Run the [weekly account query](../scripts/weekly-cohorts.sql) in a private, authorised
database session. It returns aggregates for eight closed Monday-to-Sunday weeks in UTC.
Check for eight rows and the expected dates. A failed read or incomplete result leaves the
period unverified. Without active accounts there is no median or return rate. For the latest
closed week, wait until the next week ends to measure returns.

Target for the beta: a typical active account makes **7 or more** billable reads per week (roughly one
per day). That signals the data is trusted enough to wire into a real workflow, which is the whole
thesis.

## Supporting metrics

- **Trust rate** is the share of calls marked billable. `ops_daily` includes internal
  traffic. `trust_rate_by_method` groups calls with recorded confidence, so its
  denominator can differ. Check missing methods and source failures before drawing
  conclusions.
- **Precision at the gate** compares accepted reads with verified answers. The [restored
  evaluation](../src/data/calibration.json) records 19 correct acceptances from 51 product
  examples in a 63-case test split. The 95% Wilson lower bound for 19 of 19 is 0.832.
  This historical result does not measure current traffic. Compare a fresh, independently
  labelled sample and investigate any drop before changing the gate.
- **Repeat rate**: share of accounts that call in week N and again in week N+1. A leaky bucket here
  means the output is not useful enough to come back for.
- **Cache reuse** counts calls with a recorded hit. One comparison can reuse a result and
  still pay for other work. For the [low-cost share](../docs-internal/legibility-operations.md),
  count eligible calls with a hit and less than $0.0005 in total recorded processing cost.
  Divide by all eligible calls over the same 720 hours. With no eligible calls the share is
  unknown.
- **Cost per trusted call**: extraction cost divided by trusted reads (calls at or above 0.7). Must
  stay well under the price charged. Nulls and below-gate reads are not billed, so they do not enter
  the numerator of what the customer pays, but they do carry real extraction cost, so watch this
  ratio as the honest-scope reduction shifts traffic toward structured-data sites.

## Kill criteria

Reconsider the product if, after eight weeks of beta with at least ten active accounts:

1. Median active account is below **3** trusted reads per week and not trending up, **and**
2. Week-over-week repeat rate stays below **30 percent**, **and**
3. Trust rate cannot be pushed above **0.6** without gaming the confidence score (that is, precision
   at the gate falls when the gate is loosened to lift the trust rate).

All three together means accounts try Legibility, do not trust the output, and do not return. That is a
thesis failure, not a tuning problem, and is the signal to stop rather than keep polishing.

## The live kill floor

At 06:10 UTC, the scheduled database job computes the previous UTC day's operations report
and checks the preceding seven days. With at least ten calls, a billable share rounded to
four decimals below **0.60** triggers a daily alert. This check includes internal activity.
The independent reader checks for undelivered alerts. Direct email delivery remains unwired.

The admin monthly review uses `kill_dashboard()` on demand. It shows a 28-day billable
share and account count, a 30-day outcome count and the 28-day share of calls with URL
hosts. A URL alone cannot tell us whether the source blocks bots. The monthly and daily
warnings prompt investigation. Use all three criteria above for the eight-week decision.

## What is explicitly not a kill signal

- Low raw call volume early (private beta, small N, honest zero baseline in the metrics today).
- A single noisy source (fix the source, which `trust_rate_by_method` will isolate, not the product).
- Bot-hostile retailers returning null (a known, documented scope reduction, not a trust-model
  failure; the worker's paid fallback for them was removed on 26 December 2026, with no trusted read recorded there).
- x402 settlement volume near zero in beta (it is testnet only, with no live settlement yet, and
  is off in production until a payee address is set; the wedge is discovery and trust first, settlement follows once agents depend on the data).
