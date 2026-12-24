# Sales

## Start with the failed lookup

Ask which product the buyer needed, which source they could use and what went
wrong. Find out how often that happens and who bears the cost. Ask for a
redacted example with a known answer. Establish the current workaround and
budget owner before quoting a plan. A waitlist entry, issued key or scripted
demo alone provides no evidence of willingness to pay.

| Buyer to test                                       | First question                                                 | What would count as progress                                                                                            |
| --------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Merchant or catalogue owner                         | Which page did the assistant miss?                             | An owner uses the homepage finding, checks the relevant product and returns after a repair.                             |
| Developer building a procurement or comparison flow | Which repeated lookup creates manual work or a costly mistake? | The team validates a result on its own permitted data, returns with a second real use and identifies the budget owner.  |
| Marketplace, catalogue team or agent platform       | What does a correct answer need to contain?                    | The team measures coverage and errors against its current source, including the cost of incorrect matches and refusals. |

Check the [active product objective](../docs/NORTH_STAR.md) and the
[status of earlier outreach plans](../docs/gtm/README.md). Treat these
audiences as hypotheses until there is evidence of recurring use.

## Show the product in five minutes

Use a local or authorised sandbox, a permitted example with known ground
truth and a disposable credential. Keep secrets out of the demonstration.

1. Check a homepage. Show the date, scope, finding and recommended action.
   Explain how to save the result and check it again after a repair.
2. Open Quickstart, show the key flow and read a known barcode. Compare
   the returned identity with the expected one. A barcode can lack a price.
3. On a known product URL, compare the requested page, cited page,
   observation time and individual scores. Verify the selected SKU.
   If an offer exists, inspect the currency, validity dates, variant and
   stock with the seller. A high score can accompany an expired price.
4. Repeat with the original `Idempotency-Key`. Show the receipt and
   allowance together. A deliberate new request can count again on a hit.
5. Show MCP discovery. With no valid key, a disabled pay-per-call path
   returns 401. An enabled test configuration can return a 402 quote.
   Neither response establishes that a payment settled.

For a failure, show the refusal and what the customer could try next.
A correct abstention can be useful. An unsupported match that bills a
read is a defect to investigate.

## Questions to answer with evidence

**Can this replace our scraper or feed?** Compare the same permitted URLs,
GTINs and names with the current solution. Count accepted matches, false
matches, misses, age and total cost. A store can refuse requests or require
a rendered page. Avoid promises about individual retailers or competitors
without a comparable dated test.

**Can an agent act on a score of 0.7?** That is the overall trusted-read
threshold. Check individual fields and the action's tolerance for error.
The 6 July 2026 evaluation accepted 19 of 51 labelled products. All 19
matched under that scorer. Missing prices could pass. This cannot establish
price accuracy or today's performance. See [calibration](./glossary.md)
and [what to verify](./legibility-operations.md#check-a-public-claim).

**Can I buy from a returned price?** Do not automate purchases from these
figures alone. The worker refuses expired, future, negative and mixed-currency
offers only when the page states those terms. A cached price can be up to an
hour old. Compare against the seller at decision time. Do not sell reads for
automatic buying.

**What can we integrate?** REST provides `read_product`, `resolve_product`,
`brief_product`, `compare_products` and `report_outcome`. MCP offers read and
resolve. Name resolution depends on search availability. Customer product
webhooks are planned. See the [API guide](./api.md) for exact request shapes.

## Terms to confirm before selling

| Plan    | Monthly price | Included trusted reads | Published rate above allowance |
| ------- | ------------: | ---------------------: | ------------------------------ |
| Free    |            $0 |            Up to 1,000 | Hard stop                      |
| Starter |           $29 |                  5,000 | $0.01 per read                 |
| Growth  |          $199 |                 50,000 | $0.005 per read                |

Free needs no card. A processing safety limit can stop reads sooner. A
qualifying comparison counts once. A null result uses no trusted allowance.
`cost_usd` estimates processing cost. Usage can show an estimated overage
before the applicable price and invoice have been reconciled.

Confirm [current terms](../src/data/plans.json) and [billing readiness](./finance-billing.md)
before promising checkout or settlement. The December 2026 status in this
repository recorded a card activation blocker and disabled testnet payments.
Any current state needs separate verification. Do not promise mainnet, an
SLA, a support channel or a custom plan. Bring exceptions to the founder.

Reviewed against the local application on 23 December 2026.
