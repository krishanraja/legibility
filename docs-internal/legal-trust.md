# Legal and trust review

## Scope of the interim pages

The 22 December 2026 revisions of `/privacy` and `/terms` went live with the
[23 December release](./legibility-operations.md#evidence-from-23-december). They replaced
interim pages dated 27 October. Confirmation of the hosted configuration, retention
practice, processors, controller details, consent requirements and response commitments
is not recorded here. Counsel review remains open before paid general availability.
The pages do not authorise a launch or set new commercial terms.

The site checker examines one public page. An emailed finding creates a waitlist
record as well as the saved result. It does not establish product coverage, an AI
assistant's recommendations or lost sales. The public index has a separate weekly
collection. The product API uses a separate worker.

## DMCA and takedowns

1. Review `/takedown` submissions in `takedown_requests` and approved support channels.
   The form confirms receipt. Aim to acknowledge within 24 hours. Obtain approval
   before contacting the requester or changing live data.
2. Verify standing, scope and the precise URL, barcode or published finding. Check the
   index, saved reports and other references separately. Follow [the operator
   procedure](./ops.md#takedown-received) for the evidence and approval record.
3. Migration `20261222010000` preserves a restriction marker through cache purges.
   Migration `20261222200000` checks the last confirmed final URL and retains the
   association between known redirected references after ordinary expiry. Verify
   both migrations and a fresh read, cache hit and repeat after purge.
4. Expect `source_restricted` for a known blocked key. If the source check fails,
   withhold the result and investigate. A request may have to reach the worker
   before the app learns of a new destination. This is no guarantee of complete
   discovery across a site, intermediate redirects or name searches.
5. Record the review decision and evidence in the restricted log. Confirm the
   specific scope before resolving the request. The pending queue has an operator
   check. Confirm schedule, delivery and acknowledgement separately.

## Source access

The checker and scheduled reader identify LegibilityBot, check robots rules and
recheck redirected paths. Product URL inputs undergo a policy check before dispatch.
A returned URL can be checked after the worker fetches it. For discovery by name,
barcode or redirect, independently verify the worker's permission at each hop.

Earlier operator notes reported an ordinary browser user agent on some worker
requests, optional external rendering and search services, and an optional Bright
Data Web Unlocker configuration observed on 15 November 2026. The worker's code
dropped the browser user agent and the unlocker on 26 December 2026. The worker is a
separate deployment. Current provider settings, permitted use, coverage, credits,
costs and processing locations remain unverified. Treat blocked and challenge
pages as unsupported for commitments. Keep any disputed source out of a launch
until its access, processing and terms have been reviewed. Do not attempt to
circumvent a restriction.

## Product claims

A product with overall confidence of at least 0.7 can count as trusted when the
response meets the contract. The [measurement rules](./legibility-operations.md)
also apply endpoint, calibration and population checks. The score estimates product
accuracy. It does not verify every field or establish a current probability for a
particular site. Treat the historic calibration and its labels as dated evidence.
Recheck the labelled evaluation set and the deployed version before quoting rates.

Structured JSON-LD, Shopify, eligible OpenGraph pages and catalogue lookups can
supply facts. Search depends on provider access. A price range can come from one
page. Several methods may repeat one offer. The [observation rules](./legibility-operations.md#check-a-product-observation)
say which offer terms the worker refuses and how long a cached price is reused. Verify
the current variant, stock, currency and final amount with the seller. No check compares
returned prices with live sellers, so make no claim about price accuracy.

## Personal data and deletion

Consult [the data inventory](./data-model.md#personal-information) and `/privacy`.
Treat account IDs, event IDs, URLs, campaign tags, IP digests and optional outcome
notes as potentially identifying. A filter on a note cannot establish anonymity.
Do not request customer identities or include them in fixtures or incident reports.

The earlier playbook sets a 30-day target for account requests. Verify identity,
apply the applicable legal timeframe and keep the case open through confirmation.
A successful account deletion cascades to usage, outcomes, subscriptions, keys,
linked Founding entries, trials, referral and checkout records. Check for admin
references first. A reviewer can still be referenced by `waitlist.approved_by`.

Inspect saved checks and their email links, waitlist entries, support cases,
unlinked tests, audit records, private source associations, cache markers, payment
records and third-party copies separately. Another requester can reference the same
finding. Preserve applicable restrictions and legally required records. Document what
remains, why and who is responsible. Verify the result before communicating closure.

## Payments and hosting

Stripe checkout, a signed event, a paid invoice and an active entitlement are
different facts. Test provider reconciliation before enabling payment. The x402
integration is separate. The previous production report on 21 December listed
test payments as off. Local simulations do not establish settlement, custody,
payee or network readiness. No real payment is authorised by this runbook.

The configured architecture uses Supabase for storage and authentication and
Vercel for application hosting. Verify the actual deployments, subprocessors and
regions. No residency commitment has been established.

## Audit coverage

The candidate records manual trial, internal-account and waitlist decisions in
`audit_log` in the decision transaction. Takedown intake, key revocation, billing
events and refunds need their own evidence. Do not assume a corresponding audit
entry exists. The original schema mentions a seven-year audit objective. Verify
actual retention and deletion controls before making that commitment.
