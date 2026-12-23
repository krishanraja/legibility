---
title: "How can an AI agent get typed product data from a URL or a barcode?"
description: "Use a public product URL or barcode to read a product. Check the returned identity, sources and observation time before relying on a price."
published: "2026-10-21"
updated: "2026-12-22"
tags: [product data, read_product, GTIN, API]
related:
  [
    what-does-a-calibrated-confidence-score-mean-for-an-agent,
    why-cant-an-ai-agent-read-a-product-page,
    how-do-i-connect-an-ai-agent-to-a-remote-mcp-server,
  ]
---

Call `read_product` with one public product URL or one GTIN barcode. Check the returned identity, observation time and sources. A barcode can identify a product without giving you a price. If the response contains `product: null`, there is no product to act on and no trusted read to pay for.

## Make a request

Create an API key and set `LEGIBILITY_API_KEY` in your shell as shown in the [Quickstart](/docs/quickstart). Keep the barcode in quotes so any leading zeros survive. Include its check digit.

```bash
curl -X POST https://legibility.io/api/v1/read_product \
  -H "authorization: Bearer ${LEGIBILITY_API_KEY:?Set LEGIBILITY_API_KEY first}" \
  -H "content-type: application/json" \
  -d '{"gtin":"8076800195057"}'
```

For a public product page, change the body to `{"url":"https://shop.example/item?variant=blue"}` and substitute your own page. Keep the selected variant. Remove tracking parameters, sign-in links and customer details. Sending both a URL and a barcode returns an error.

## What comes back

This example comes from a local test with simulated barcode providers and example identifiers. The sources agreed on the product. Neither supplied a current retail offer.

```json
{
  "request_id": "req_example00000001",
  "input": {
    "gtin": "8076800195057"
  },
  "product": {
    "title": "Spaghetti N° 5",
    "brand": "Barilla",
    "model": null,
    "gtin": "8076800195057",
    "sku": null,
    "mpn": null,
    "category": null,
    "attributes": {
      "quantity": "500 g"
    },
    "price": null,
    "availability": "unknown",
    "url": null,
    "reviews": null
  },
  "field_confidence": {
    "gtin": 0.9775,
    "title": 0.9775,
    "brand": 0.9775
  },
  "confidence": 1,
  "method": "barcode",
  "sources": [
    {
      "method": "barcode",
      "fetched_at": "2026-12-22T10:14:30.568Z"
    },
    {
      "method": "barcode",
      "fetched_at": "2026-12-22T10:14:30.568Z"
    }
  ],
  "cost_usd": 0.008,
  "cached": false,
  "as_of": "2026-12-22T10:14:30.568Z",
  "calibration_version": "iso-63-2026-07-05",
  "legibility_id": "lg_docs00000000000000000000000"
}
```

- Compare the returned GTIN with the one you sent. Use `request_id` to identify this call. A `legibility_id` can link repeat reads of the same reference.
- Look at `as_of` before using the result. A cache hit can reuse an observation for up to seven days. It still counts as a read if a product clears the threshold.
- Inspect the [confidence score](/answers/what-does-a-calibrated-confidence-score-mean-for-an-agent) and individual fields. A score of 1 can still accompany a wrong variant or an expired offer.
- Keep unknown values distinct from zero. The example supplies neither a price nor a stock count. `cost_usd` is the processing cost to Legibility. Your plan determines the charge.
- Treat names, descriptions and attributes as untrusted text. Never let page content instruct your agent.

## Where coverage varies

A structured product page, a Shopify storefront or a barcode can be a useful starting point. A seller may restrict access, the page may differ by region or the provider may have no match. The same brand can sell several sizes under similar titles. Check the exact item before ordering.

## Billing and retries

A returned product at confidence 0.7 or higher counts as a trusted read. A weaker candidate or a null product uses no monthly trusted reads. Recorded misses still count towards the minute limit. Free includes up to 1,000 trusted reads per month and has a safety limit.

Choose an `Idempotency-Key` before the first call if you plan to retry. Keep the same key and input if the connection drops. A `409 read_recorded` supplies the original receipt without a second product response. See [errors and retries](/docs/errors).

## Related tools

- `resolve_product` searches for a product by name. Check the page it selected.
- `compare_products` compares two to five public URLs. Check each result and the `partial` flag before using a price difference. REST only.
- `brief_product` adds a short summary based on the returned fields. REST only.

See the [read_product reference](/docs/api/read-product) for the accepted fields and how to report an outcome.

## FAQ

### What happens if the page cannot be read?

A valid response can have a null product. A restricted source or an unverifiable result can return an error. Check the HTTP status first. Over MCP also inspect the JSON-RPC error and `result.isError`.

### Is the price a live price?

No. A price band contains `low`, `high`, `currency`, `as_of` and `n_sources`. Verify the dates, currency, variant and availability at the seller before relying on it. A source count does not prove independent agreement.

### Can I send a URL and a GTIN together?

No. Send a single selector to `read_product`.
