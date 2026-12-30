# Finance & Billing

## The evidence record subscription

299 USD a month, one Stripe price, kept in `evidence_plans` and never in `subscriptions`. It is what
the North Star counts. Checkout answers "not open yet" until `LEGIBILITY_EVIDENCE_BILLING` is `on`,
`STRIPE_EVIDENCE_PRICE_ID` holds the price and the secret key is set. The code never creates a price.

- Checkout refuses an account that already has an active or past due subscription.
- The webhook knows an evidence subscription by `metadata.plan = evidence`. It reads the kept row,
  asks Stripe again, then writes only if nobody else wrote in between. A clash returns 500 and Stripe
  sends the notice again (`src/lib/api/evidence-billing.server.ts`).
- Only a paid subscription at the configured price is kept as active. A trial never counts.
- A cancellation is final for that subscription. A new purchase replaces it.
- Tested with made-up Stripe replies only. No live payment has been made.

## The billing unit: the trusted read

A successful keyed product result counts once when it returns a product with
confidence of at least 0.7. This includes a cache hit. A comparison counts once
if any item qualifies. Misses and weaker candidates consume no monthly allowance.
Minute limits can still apply. See the [API rules](./api.md) and
[production measurement](./legibility-operations.md) for the other checks on
the response, account and key.

This is a usage rule. Confidence alone cannot establish the current price of a
specific variant or the availability of an offer. In the December 2026 offline
review, an expired offer and a future offer could both clear the gate. The worker
released on 23 December refuses both ([observation rules](./legibility-operations.md#check-a-product-observation)).
No check compares returned prices with live sellers, so make no claim about
price reliability.

The previous evaluation recorded precision 1.0 at the gate (Wilson lower bound
0.832), adversarial rejection 1.0, GTIN recall 1.0 and zero crashes on its own
held-out split. These are historical results for that split. They do not
measure current production error rates. Audit the source, calibration version,
observed time and method alongside any subsequent reported outcome.

## Stripe SKUs

| Plan    | Stripe product       | Price lookup key    | Monthly price | Included trusted reads | Overage         |
| ------- | -------------------- | ------------------- | ------------- | ---------------------- | --------------- |
| Free    | none (no card)       | none                | $0            | 1,000                  | none, hard stop |
| Starter | `Legibility Starter` | `plinth_starter_v1` | $29           | 5,000                  | $0.01/read      |
| Growth  | `Legibility Growth`  | `plinth_growth_v1`  | $199          | 50,000                 | $0.005/read     |

The lookup keys still read `plinth_*`. A Stripe lookup key cannot be
edited in place; changing one means minting a new price, which would
change the price IDs already stored in `plans.stripe_price_id`. The keys
are internal and nothing customer-facing renders them, so they are left
alone deliberately rather than by oversight.

**Status (2026-09-23):** live products and prices exist in Stripe
for Starter and Growth, wired to `plans.stripe_price_id` (read the ids
from that column or the Stripe dashboard).
The live webhook endpoint points at
`https://legibility.io/api/stripe/webhook` on the five events handled that day, and
the deployed handler was checked against it: an unsigned POST and a
wrongly signed POST are both rejected 400, and GET is 405. A billing
portal configuration now exists; the
account had none, so `createPortalSession` would have failed at the first
click. The handler now reads more events; the
[Stripe runbook](./ops.md#stripe-webhook-gap) lists them. Read live in Stripe
whether the endpoint sends them all.

**Historical status on 2026-09-23. Recheck before use.**
The live account reports `charges_enabled: false` with the
`card_payments` capability **inactive**, while `details_submitted` is true
and `requirements` is null. Stripe's Checkout API refuses with "No valid
payment method types for this Checkout Session". The API cannot clear it:
`POST /v1/account` answers "You cannot use this method on your own
account: you may only use it on connected accounts." The owner needed to review card activation in the Stripe dashboard.
There was no recorded first charge or live subscription at that check.
Use the [inbound billing runbook](./ops.md#stripe-webhook-gap) to check
current capability, endpoint selection and restricted key access. A local
receipt or a successful redirect cannot establish live readiness.

**Webhook endpoints.** A second endpoint was deleted on
2026-09-23. It pointed at `https://plinth-tan.vercel.app/api/stripe/webhook`,
the retired deployment, whose Vercel project no longer exists and returns
404; it was still enabled on the same five events as the live endpoint, so
every subscription event was being delivered twice, once into a black
hole. Stripe retries a failing endpoint for three days, so this was also a
standing source of delivery-failure noise hiding a real failure.

Two endpoints on this account belong to other products and are left alone
deliberately, but both currently 404 and are worth a decision:

- One to a `stripe-webhook` edge function on the old shared Supabase
  project, now CTRL's; the function is gone.
- One to the n8n workflow
  `plinth-stripe-revenue`. n8n returns 404 for a production webhook whose
  workflow is deactivated, so this one may be dormant rather than dead and
  is recoverable by reactivating the workflow.

Subscriptions are flat monthly in v1. Free requires **no card**.

**The billing handler, released 2026-12-23.** The inbound handler uses the signed
notification to identify the customer and event. It rechecks mutable records
with Stripe and verifies the paid period on the item. Signed, terminal
cancellations can be recorded without a provider read. The subscription,
related invoice and event receipt commit together. The dashboard shows a
paid invoice's paid amount, or the remaining balance on an open invoice.
The subscription status determines the allowance. A late failure notice
alone cannot reverse a recovered subscription.

**A trial (A8)** gives an account a separate allowance for up to 30 days.
An admin grants one on the Trials tab at `/dashboard/waitlist`. An automatic
grant for a new Founding key requires `FOUNDING_AUTO_TRIAL=true`. The
default is 5,000 trusted reads. Each account can have one trial. A paid
plan takes priority. The Free plan applies to an unpaid account after the
trial ends or reaches a limit. A trial requires no card and creates neither
a charge nor a subscription.

The cost limit uses the larger of mean and 95th percentile cost per call over
30 days, multiplied by the allowance and a safety factor of three. Calculate
in microdollars and round up once to whole cents, with a 3,000-cent floor.
A confirmed sample of zero calls uses $0.02 per call. A failed or incomplete
measurement stops an automatic grant. The Free key remains usable under its
plan limits. Check the actual entitlement and grant history before considering
a manual trial. See [the operator procedure](./ops.md#grant-or-end-a-trial).

## Quota enforcement

- **Before the worker call**, `entitlement_check` (RPC) decides whether
  the account may spend. If the account is over its included trusted
  reads with no overage headroom (Free is a hard stop), it returns
  **402** before dispatch. A miss after dispatch consumes no trusted read
  but can still incur a processing cost.
- A **free cost fuse** backstops the Free tier: even if quota accounting
  drifted, Free-tier spend is capped so an abusive caller cannot run up
  real COGS. Free is a hard stop, not metered overage.

## Overage

```
billable_reads = count(usage_events where product is not null and confidence >= 0.7)
overage_cost   = max(0, billable_reads - included_reads) * overage_rate
```

- **Free:** no overage. At 1,000 trusted reads the account hard-stops and
  is prompted to upgrade. No card, no surprise bill.
- **Starter / Growth:** overage accrues per trusted read over the included
  count, at the plan rate.

**Not yet auto-billed.** Overage is **measured** in `usage_events` but is
**not yet reported to Stripe as metered usage**. Auto-overage-to-Stripe is
a roadmap item, founder-gated on the live canary (we do not push a first
metered charge to a customer until the live-Stripe path has been proven
end to end once). Until then, overage is a reporting figure, not an
automatic invoice line. Usage shows the excess count and an estimate using
the current plan rate, including fractions of a cent. If the rate is unavailable
the count remains visible. Review any plan changes during the month before
reconciling the actual amount with the customer.

The public terms say the same thing, and must keep saying it. Section 06
of `/terms` previously read "Overage above your included calls is billed
on the same invoice", which described a system that does not exist and
would have been the first thing quoted back at us in a billing dispute.
It now says usage above the allowance is measured and shown but never
charged without telling the customer first. If auto-metering ships, that
paragraph is part of the change, not a follow-up to it.

## x402 settlement

- **Status:** implemented on **Base Sepolia** (testnet). The code verifies
  a payment, reads, and settles only for a trusted read, but **no live settlement has occurred yet**;
  it is blocked first on a payee address (`/api/health` said `x402: off` on
  2026-12-21) and then on a Base Sepolia faucet top-up, both founder actions. Treat
  x402 revenue as **$0 to date**. Mainnet is a later milestone, not GA-gated
  copy we should ship as if live.
- Per-call USDC settles directly to `X402_RECIPIENT`; we do not custody funds.
- x402 and Stripe are independent payment paths. Paying over x402 does not
  credit a Stripe account.
- For accounting, use confirmed settled live payments in `x402_settlements`.
  Exclude testnet amounts, refusals and pending records. Each payment has at
  most one ledger row. No window before `capture_sources` is verified. A
  pending confirmation blocks export for its dispatch window. See
  [payment reconciliation](./legibility-operations.md#reconcile-a-payment).
  The ledger stores no transaction hash and no wallet address, so tying a
  row to a chain transaction means matching the recipient wallet's
  on-chain history by time and amount. No real settlement exists yet.

## COGS

The [meter](../src/lib/api/meter.ts) stores the service's reported processing
cost in `usage_events.cost_usd`. It does not measure the price paid by the
customer. A free read, included paid read and additional read may have the
same processing cost. A cache hit can still have nonzero cost.

**Check what is missing.** New keyed receipts with `meta.worker_cost_complete`
set to false contain a subtotal of the available worker estimates. One item
can succeed while another loses its response after processing. Include the known
cost and investigate the gap before reporting margin. Older comparisons have no
completeness flag. Work outside the keyed ledger needs its own reconciliation.

At the full included volume, a 60% margin leaves $11.60 on Starter and $79.60
on Growth for all direct costs each month. That is $0.00232 and $0.001592 per
included read respectively, before allowing for misses, payment fees or hosting.
These are limits implied by the list prices, not forecasts.

Compare reconciled subscription revenue for the period with the costs of
all attempts, including unbilled work. Keep provisional overages separate.
Confirm the provider invoice, infrastructure costs and actual included
volume before reporting gross margin. A usage record alone cannot establish it.

The optional unblocker fetch was removed from the worker on 26 December 2026, so this
cost no longer arises. The November 2026 operating note estimated $0.003 for a successful
one. At the advertised additional-read rates this would leave 40%
on Growth and 70% on Starter before any other cost. This example assumes one
paid additional read, one such fetch and no retries. Recheck configuration,
permissions, supplier rates and actual availability. Do not infer current
coverage from the historical configuration. Name resolution can also incur
search charges.

Investigate weekly weighted margin below 60% when verified revenue and
costs are available. With zero or unverified revenue report the margin as
unmeasured.

## Invoicing

- Stripe invoices are mirrored to the `invoices` table for in-app history.
- Tax: collected via Stripe Tax once domiciled.

## Revenue recognition

- Subscription: monthly straight-line.
- Overage: at invoice date (once metered reporting is live; today it is a
  measured figure only).
- x402: at settlement (none to date).

## Refunds

See [support.md](./support.md). Process via Stripe; mirror to `invoices`.

---

Last reviewed: 2026-10-27.
