# North Star

Status: Current
Owner: Krish Raja
Last verified: 2026-12-29

> By March 2027, Legibility's main revenue is paid evidence-record subscriptions: shops and their advisers pay for an independent, time-stamped record of what a shop page showed an AI shopping agent.

Set by Krish on 29 December 2026, replacing the 18 October 2026 aim of agents paying per call. Pay-per-call in USDC (x402) is parked, not deleted. The new aim is not reached yet. It is what every session in this repository works toward.

Ruling (Krish, 2026-12-29): Legibility becomes an independent, time-stamped witness of what online shops showed AI shopping agents, sold as evidence for disputes and audits.

Serves: the goal "He owns a group of companies built to last for generations", which is one of Krish's goals (they are kept in ai-harness `state/goals.yaml`). Legibility, a service that keeps a dated record of what a shop page showed, is one of Krish's four smaller products, which have to run by themselves. The goal comes from this line of his Ikigai, which is his written purpose, in his own words: "What the company is worth, sold or held."

Job: sell sealed evidence of what a shop page showed, on a monthly subscription, without asking Krish for anything once payments can complete.

## The number

**Paid evidence-record subscriptions**: the count of accounts with an active evidence plan. The first reading cannot be taken until the subscription table is applied and a payment can complete. Until then the number is unmeasured, which is U4.

```yaml north-star-metric
metric: "Paid evidence-record subscriptions"
unit: count
direction: up
target: 30
deadline: 2027-03-29
ladder_shape: front-loaded
source: "Supabase legibility: evidence_plans with status active, excluding Krish's own accounts"
status: active
ladder:
  - [2026-12-21, 0]
  - [2026-12-28, 0]
  - [2027-01-04, 0]
  - [2027-01-11, 1]
  - [2027-02-08, 5]
  - [2027-03-08, 15]
  - [2027-03-29, 30]
```

The weeks before 11 January 2027 are 0 because a paid evidence-record subscription cannot complete until Stripe is live.

Urgency (U1 to U5) is worked out every week from where the number stands against that week's target, by [the harness contract](https://github.com/krishanraja/ai-harness/blob/main/contract/north-star-metric.md). A number nobody can measure is U4.

The older trusted-reads count stays in [`docs/KILL-CRITERIA.md`](KILL-CRITERIA.md) as a parked measure of the API. It is no longer the North Star.

## How to use it

- Read it before any work, every session.
- Before you start, say which part of it the task moves. If the task moves nothing toward it, say so first and let Krish decide.
- Prefer the work that moves it furthest, and close each session by noting what moved.
- Only Krish changes this file. Record his ruling in the commit body as `Ruling (Krish, YYYY-MM-DD): ...`.
- When it is reached, say so and ask Krish for the next one.
