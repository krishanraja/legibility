# Legibility · Internal Project Documentation

You are an AI agent (or human) picking this project up cold. Read this file
first, then jump to the role document that matches your task.

## What Legibility is

Legibility keeps a dated record of what a shop page showed. The free check at
`/check` compares what a person could read with what an agent could take. A
sample pack is at `/sample`. Named shop results stay off until a lawyer has
read that plan.

Developers and agents can also look up products through REST or MCP. A URL,
GTIN or fuzzy name can yield a typed product, field confidence and cost. A
lookup can also return no product. Pay-per-call over x402 is parked.

**What every task here serves:** paid evidence-record subscriptions. The target and deadline are in
[../docs/NORTH_STAR.md](../docs/NORTH_STAR.md). The current reading and the next step are in [../NOW.md](../NOW.md).

**Status (2026-12-30): live** at https://legibility.io. The free check, the evidence pack and
the sample are open. The 299 USD subscription, daily sealing and named shop results are
switched off. The four product tools, key auth, metering, rate limiting, the dashboard, Stripe
checkout wiring and the MCP server are deployed. No card payment can
complete yet (the Stripe account cannot charge), and x402 is parked. The growth engine's app contract,
A1 to A8 (internal list, attribution, growth export, Founding 200 page, x402
ledger, MCP metadata and registry entry, 30-day trial), is deployed: the Founding 200
page stays paused until the Turnstile keys exist, and `server.json` is not yet
published (it was due by 5 November). What still needs Krish is in [../docs/OUTSTANDING.md](../docs/OUTSTANDING.md) and the
runbooks in [ops.md](./ops.md). The developer-facing front door is the
repo-root [README.md](../README.md).

## What makes the evidence worth paying for

1. **Independent.** Neither the shop nor the buyer made the record.
2. **Two views of one page.** What a person could read, beside what an AI shopping agent could take.
3. **Dated by somebody else.** DigiCert signs the fingerprint with the time.
4. **Checkable without us.** Two free commands test a pack, even if Legibility is gone.
5. **Plain about its limits.** A pack never says that a buyer agreed or that a dispute is won.

The product API keeps its own strengths (one schema, a score for each field, a price as a range, a
cost on every read). It is a second product for developers, not the reason a shop pays.

If you change any of these, update this file AND `docs-internal/product.md`.

## Before an operator promises a result

The [support guide](./support.md) covers an uncertain receipt, immediate
key revocation and a withheld result. Check the [claim limits](./marketing.md)
and [seller terms](./sales.md) before showing a price. Keep a failed
measurement distinct from a verified zero. A dated deployment note cannot
establish that a local change is live.

## Routing table

| You are working on...                    | Read                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| Product strategy, roadmap, positioning   | [product.md](./product.md)                                                          |
| Code, schema, server functions, routes   | [engineering.md](./engineering.md)                                                  |
| Tables, RLS, retention                   | [data-model.md](./data-model.md)                                                    |
| REST, MCP, x402, webhooks, rate limits   | [api.md](./api.md)                                                                  |
| Visual system, voice, logo usage         | [design.md](./design.md)                                                            |
| Selling, ICP, objections                 | [sales.md](./sales.md)                                                              |
| Launch, channels, messaging              | [marketing.md](./marketing.md)                                                      |
| Scheduled readings and incident recovery | [legibility-operations.md](./legibility-operations.md)                              |
| Runbooks, incidents, rotations, admin    | [ops.md](./ops.md)                                                                  |
| Customer support, common tickets         | [support.md](./support.md)                                                          |
| TOS, privacy, takedown, PII, custody     | [legal-trust.md](./legal-trust.md)                                                  |
| Plans, overage, Stripe, x402 settlement  | [finance-billing.md](./finance-billing.md)                                          |
| Auth, RLS posture, secrets, abuse        | [security.md](./security.md)                                                        |
| Branching, commit style, ship checklist  | [contributing.md](./contributing.md)                                                |
| Definitions of any unfamiliar term       | [glossary.md](./glossary.md)                                                        |
| Raising the quality of any part          | [quality manual](../docs/QUALITY_MANUAL.md)                                         |
| What is stuck, and whose move it is      | [outstanding](../docs/OUTSTANDING.md)                                               |
| The shop record, seals and receipts      | [shop-record.md](./shop-record.md)                                                  |
| The made-up shops where agents practise  | [practice-street.md](./practice-street.md)                                          |
| Writing or publishing an answer          | [answer hub](../docs/ANSWER-HUB.md), then its [backlog](../docs/answers-backlog.md) |
| Rotating a secret                        | [security-rotation.md](../docs/security-rotation.md)                                |
| Adding a route file                      | [routes](../src/routes/README.md)                                                   |
| Working with the shared harness          | [harness context](../docs/HARNESS_CONTEXT.md)                                       |

## Public docs

The repo-root [README.md](../README.md) is the developer front door (quickstart, tools, auth).
Customer-facing docs live at `/docs/*` (file routes under `src/routes/docs.*.tsx`). The
North Star is [../docs/NORTH_STAR.md](../docs/NORTH_STAR.md); the kill metric and stop conditions
are in [../docs/KILL-CRITERIA.md](../docs/KILL-CRITERIA.md).
Internal docs (this directory) carry the "why" and the things we will never put on a marketing page.

`docs/gtm/`, `docs/AUDIT-2026-08-06.md`, `docs/AUTONOMOUS-HARDENING-PLAN.md`,
`docs/PHASE-0-RECONCILIATION.md` and `docs/history/` are dated records. Do not take current
instructions from them.

## Keeping docs in sync

This README is the load-bearing index. When you change a load-bearing
rule here (or in any role doc), update this README in the same pass.

---

Operating guidance reviewed locally on 30 December 2026. Check deployment status separately.
