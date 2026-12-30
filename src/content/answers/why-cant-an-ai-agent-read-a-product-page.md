---
title: "Why can't an AI agent read a product page?"
description: "Separate access and markup problems on a homepage from a failed product lookup, then check the evidence before changing your site."
published: "2026-10-21"
updated: "2026-12-22"
tags: [machine readability, structured data, crawlers]
related:
  [
    how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode,
    what-does-a-calibrated-confidence-score-mean-for-an-agent,
  ]
---

A site may deny access, load product details only after JavaScript runs, or publish too little structured information to identify the product. A timeout can also interrupt a read. Check what the crawler actually received before changing the site. A homepage result cannot tell you whether every product page is readable.

## What readable means here

The weekly homepage index inspects the HTML before scripts run. It looks for a typed JSON-LD block or at least two different Open Graph fields with values. If the page describes one product, that product also needs a price and a stock status. LegibilityBot checks robots.txt on the way. A positive result says that markup exists. It cannot predict a recommendation or validate a catalogue.

## Six possible homepage findings

- A [restriction or browser challenge](/why/blocked) can prevent a read. A single HTTP 403 in the free check is inconclusive.
- [Very little text](/why/js_shell) means the initial response had fewer than 500 characters of text and no qualifying markup. A brief page and a shop that loads its content later can look alike.
- [No usable markup](/why/no_structured_data) can mean a block was present but invalid. Inspect the page source.
- A [robots.txt rule](/why/robots_disallowed) can ask LegibilityBot to skip the requested path. Respect that choice.
- A [timeout](/why/timeout) means the fetch did not finish in time.
- An [inconclusive check](/why/error) can follow an unexpected HTTP status, a policy check failure or an incomplete response.

## Two questions for product lookups

Could the reader [identify this item](/why/not_a_product)? A store homepage can pass the markup check and still have no single product to return.

Did the candidate [meet the threshold](/why/low_confidence)? A lower return threshold may reveal a weaker candidate. A single lookup still needs a verified product at confidence 0.7 or above to use a trusted read.

## What a site owner can do

Try the [free page check](/check) on one product page, without an account. It compares what a person can read with what an agent can take. If the agent side is empty, inspect the original HTML and add the type that describes that page. A homepage might describe an organisation. A product page should describe its particular product and offer. If access is restricted, first decide whether the policy is intentional.

## What an agent can do with a failed read

Check the HTTP status and, on MCP, the tool error. A valid `read_product` result with `product: null` uses no trusted reads. A restricted source or a failed verification can return an error instead. A barcode can help identify a product even when you have no price. Respect access restrictions. See [how to get typed product data](/answers/how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode).

## FAQ

### Does Legibility render JavaScript before deciding?

The page check and the index inspect the initial HTML without executing the page’s scripts. Other crawlers may behave differently.

### Does Legibility get around blocks or robots.txt?

The page check stops when its crawler is disallowed and does not use a proxy to get around a refusal. The separate product API can use different extraction methods. A page check does not certify access by another reader.

### Can I check my own site?

Yes. Enter a domain at legibility.io and get a verdict with no account and no payment.
