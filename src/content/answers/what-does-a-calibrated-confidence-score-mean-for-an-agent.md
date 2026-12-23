---
title: "What does a calibrated confidence score mean when an agent reads product data?"
description: "Understand the 0.7 threshold, the limits of one 63-item evaluation and the checks an agent should make before relying on a price."
published: "2026-10-21"
updated: "2026-12-22"
tags: [confidence, calibration, trust gate]
related:
  [
    how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode,
    why-cant-an-ai-agent-read-a-product-page,
  ]
---

A calibrated score describes how often similar results were correct in an evaluation. Legibility uses 0.7 as the threshold for a trusted read. A high score alone cannot tell an agent whether a price is current, a variant is right or a seller will honour an offer.

## What calibration means

If a score is well calibrated on a representative set of examples, about seven in ten results scored 0.7 will meet the evaluation’s definition of correct. The definition matters. Matching a title does not establish the accuracy of a price. Performance can change across retailers and over time.

## What Legibility measured

The record dated 6 July 2026 covers 63 held-out examples for `iso-63-2026-07-05`. We restored the database row from an earlier report after the original row was lost. Restoring it gave us no new evidence about current performance.

The archived test contained 51 products and 12 examples to reject. **19 products cleared the threshold.** All 19 counted as matches under the test rules. The other 32 products did not produce an accepted match. That puts recall at about 37% on those products.

- Precision among accepted matches was 1.0. The Wilson lower bound was 0.832.
- GTIN recall and rejection of the included adversarial examples were both 1.0.
- Expected calibration error across the full score range was 0.19.

The match test did not require the brand, currency or high end of a price band to agree, and a missing price could still pass. The figures describe one run. They cannot establish current accuracy for a retailer or every field in a result.

## How to use the score

1. Check for an error and then for a returned product. Use `confidence` as one signal for deciding whether to continue.
2. Verify the item, size and variant. Inspect `field_confidence` where a field matters. Check prices, offer dates and stock with the seller before ordering.
3. Compare `as_of` with the age your task allows. A cache hit can reflect an earlier observation.
4. Keep `request_id`, `calibration_version` and any `legibility_id` with your decision.
5. Use [report_outcome](/docs/api/read-product#additional-tools) to tell Legibility when a product or price was wrong. Reporting is free.

## When a read counts

An API call that returns a product at confidence 0.7 or higher uses a trusted read. A miss or a weaker match uses no trusted reads. Recorded calls can still count towards the minute limit.

## FAQ

### Can I change the threshold?

Yes. Set `min_confidence` between 0 and 1 for `read_product` or `resolve_product`, or for `brief_product` on REST. The threshold for billing stays at 0.7. A stricter return threshold can give you a null product even above 0.7.

### Can I treat a score of 1 as proof of a correct offer?

No. The offer may be limited to another region, past its end date or missing conditions. Check the original listing before spending money.

### How large was the evaluation?

One held-out split of 63 items. Evaluate your own products and failure cases before relying on the score.
