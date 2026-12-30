# Marketing

## What a visitor can establish

A shop can check one public page, see where its words and its data disagree, and keep a signed,
dated record of both. A developer can ask for a product by URL
or GTIN, or try a name search. These are different tasks. Use the customer's
starting question to decide which to show first.

| Claim                          | Evidence to show                                                                       | Where to stop                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| The page showed this on a date | An evidence pack whose fingerprint and signature both check out                        | It cannot show that a buyer agreed, or that a dispute will be won.                 |
| This product was returned      | A permitted request with expected identity, actual source and observation time         | A barcode may lack a price. A name can resolve ambiguously. Respect refusals.      |
| This read counted              | A delivered product at overall confidence of at least 0.7 and a verified usage receipt | An individual field can still be wrong. The score does not promise a success rate. |
| This is what the service cost  | A processing estimate with evidence that all attempts were measured                    | Separate plan charges, estimated overage and actual payment.                       |

A cached reading with a price can be up to an hour old, and one without a
price up to seven days. The service [refuses unsafe offer terms](./legibility-operations.md#check-a-product-observation)
only when the page publishes them. Never suggest automatic buying based on
a returned price alone. The public homepage index uses a separate weekly
cycle and a fixed sample of 20 sites.

## Evidence before publication

Show a known example and a refusal with the same relevant controls. Label
every fixture and preserve the observation date. Name the size, scoring
rule and limits of any evaluation. See [public claims](./legibility-operations.md#check-a-public-claim).
Use current, attributable evidence for comparisons, customer results and
partner claims. Obtain approval before publication or outreach.

Potential channels include developer communities, technical posts, an
approved MCP directory listing and direct interviews with teams that can
describe a recent lookup failure. A useful first demonstration is a repair
followed by a recheck. A developer can inspect a returned field and
reconcile a retry. Test whether the visitor can explain the limits before
optimising the invitation.

See the [sales guide](./sales.md), [financial status](./finance-billing.md)
and [outreach history](../docs/gtm/README.md). The previous registry target
passed in November. Verify the current listing before announcing it.

## SEO

Primary keyword set:

- "chargeback evidence"
- "proof of what a web page said"
- "AI agent purchase dispute"
- "product data API"
- "MCP product server"
- "agent shopping API"
- "product confidence score"
- "schema.org product API"

Single H1 per page. Distinct meta description per route. Canonical and
og:url match the route, never the homepage.

## Launch checklist

The ticks below are historical entries from 21 December 2026. Confirm each
dependency against the intended deployment. No publication is authorised by
this checklist.

- [x] `legibility.io` DNS pointed at Vercel and resolving. Never reference
      `onplinth.io`, `plinth-tan.vercel.app` or `plinth.sh`, which are dead.
- [x] `APP_ORIGIN` set to `legibility.io` in `src/config/product.ts`.
- [ ] Owner email + support@ alias.
- [ ] Stripe live; Free/Starter/Growth SKUs live; live checkout canary run
      once before pushing conversion.
- [ ] First waitlist approvals batched and emailed.
- [x] Metrics dashboard live (`/dashboard/metrics`: North Star weekly, trust
      rate by method, golden-eval runs).
- [ ] Status page live.
- [ ] HN post drafted, demo recorded with a known answer and a refusal.

## Do-not-say list

- "AI-powered"
- "Real-time" (we have caches and price bands; say so)
- "Enterprise-grade" (until we have one)
- "Any URL" or "works on every store" (structured + barcodes today; hard
  retailers are roadmap)
- "Webhooks" (they do not exist yet)
- x402 or pay per call, as something a customer can use (it is parked)
- "Wins disputes", "bank approved" or "court ready" (a pack shows what a page said, no more)
- "The Stripe of product data" (or any "the X of Y")
- Em dashes (see design.md)

---

Product claims reviewed against the local application on 30 December 2026.
