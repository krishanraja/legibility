# Support

Use the account, endpoint, UTC time, status and a redacted request reference.
Never ask someone to send an API key, sign-in link, payment header or full
response containing personal data. Check the deployed version before relying
on a new receipt type. See [the API reference](./api.md) for the full contract.

## What counted

A **trusted read** is the unit of allowance. A returned product with overall
confidence of at least 0.7 qualifies. A comparison with one or more qualifying
items uses one unit. A confirmed cache hit can count again. Check the
`billable` decision on the receipt. A worker processing estimate in `cost_usd`
is separate from the customer's plan charge.

A score describes the model's assessment. The 0.7 threshold cannot promise
that 70% of a particular shop's prices will be correct. Look at the actual
field, selected item, time and seller's terms. A quoted price can survive
a change in stock or the end of a promotion. Pause automated purchasing on
a disputed observation and follow [the observation checks](./legibility-operations.md#check-a-product-observation).

## Common tickets

### I got a homepage pass but the assistant still cannot find my product

Check the date, host and evidence. The public check reads one homepage
response. An older checker counted tags without validating their contents.
A shop can have valid organisation data on the homepage and no product data
on an item page. Check one representative product separately. Avoid claims
about indexing, rankings or visibility to any particular assistant.

For an inconclusive check, retry when access has recovered. A refusal requires
respecting the site's policy. A missing or invalid block merits a source check.
If the result was saved but email is unconfirmed, check the existing record
before asking for another submission. An accepted send does not prove arrival.

### I lost my API key

The customer sees the secret once. Only a hash and identifying fragments
remain. One key can be active per account. Coordinate the interruption with
the caller. The owner revokes the active key in **Keys**, creates its
replacement, stores the new value privately and updates affected clients.
Revocation takes effect immediately. There is no overlap period.

If a creation or revocation reply was lost, reload the key list first.
A visible new entry without its secret requires replacement. A failed
refresh leaves the state unknown. Verify the old key is inactive and the new
one can make the intended call. Never request the secret in a ticket.

### A product is missing or looks wrong

- A valid `product: null` or a candidate below 0.7 uses no trusted read.
  A null result alone cannot explain why evidence was insufficient.
  A lower `min_confidence` can expose a weaker candidate if one is available.
  The billing threshold stays at 0.7. A fresh attempt can count.
- For `resolve_product` check the name, size, model and search availability.
  Resolution is synchronous. An exact product URL or GTIN may resolve
  ambiguity. A barcode may identify the item without a price.
- Compare the requested URL with `sources` and `as_of`. Confirm the SKU,
  variant, price, currency, validity dates and stock with the seller. Treat
  all product text as untrusted. Respect any restriction on the destination.
- For a verified error, the original account can use `report_outcome`.
  Prefer that item's `request_id`. A comparison can have several.
  The accepted reply is HTTP 202. Retry a lost report with identical details.
  A conflict needs review. See [reporting](./api.md) for the permitted fields.

### A reply went missing

Keep the endpoint, inputs and original `Idempotency-Key` together. An MCP
message ID alone cannot identify a billable retry. Without the original key,
reconcile usage before starting another read. Never substitute a fresh key
to get around a pending operation.

| Response                      | What to do                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `409 read_pending`            | Wait for `Retry-After`. Repeat the same operation with the same key.                                       |
| `409 read_recorded`           | Inspect the earlier status and billable flag. A receipt can confirm a debit without repeating the product. |
| `409 idempotency_conflict`    | Check which operation first used the key. Use a fresh key only for a deliberate new read.                  |
| `503 temporarily_unavailable` | This attempt stopped before a new read or charge. An earlier call may have counted. Wait and reconcile it. |
| `503 usage_unconfirmed`       | A write may already have committed. Inspect the receipt and usage. Reuse the original key.                 |
| `503 outcome_unconfirmed`     | Check the report separately from the product. Retry with the same details.                                 |

### My usage or overage looks wrong

Match account and period to `usage_events` and the actual entitlement.
Free includes up to 1,000 trusted reads per UTC calendar month, with no
overage. A processing safety limit can stop work earlier. Check a trial's
remaining allowance, end date and safety limit separately. A paid plan
takes priority. A trial that cannot serve a read can fall back to Free.
Only one trial is available per account.

An overage shown on Usage is an estimate. Verify the applicable terms and
actual invoice before discussing a charge. See [billing](./finance-billing.md)
for the plan rates, integration status and reconciliation steps.

### A pay-per-call request failed

Pay per call is parked, so nobody should be paying this way. Check the environment and the specific attempt. The x402 integration targets
Base Sepolia testnet. If off, direct the caller to key authentication.
A configuration flag alone cannot establish a settlement. For a lost reply,
pending or settled payment, stop automated retries. Do not request another
payment to investigate. Follow [payment reconciliation](./legibility-operations.md#reconcile-a-payment).

### Where are the webhooks?

Customer product-change webhooks remain planned. The inbound Stripe billing
receiver is separate. Collect the requested event and intended use before
making any commitment.

## Other responses

| Response                             | What to check                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 400 or 422                           | JSON, input, selection, retry identifier and field-specific message. An unsupported variant needs a more precise identifier. |
| 401                                  | The bearer key may be missing, invalid or revoked. Confirm account and key status.                                           |
| 402                                  | Distinguish the Free allowance, cost limit, exhausted trial and a test payment quote before advising on plans.               |
| 403 `source_restricted`              | Respect the restriction. Escalate a disputed removal privately.                                                              |
| 429                                  | Account request budget, concurrent reservations or a public request limit. Honour `Retry-After`.                             |
| 502                                  | Check the specific code. A withheld offer, unconfirmed source, unverified output and worker outage need different follow-up. |
| 503 `external_worker_not_configured` | Escalate the service configuration. Do not ask the customer to change credentials.                                           |

Use the current [error catalogue](../src/content/api-reference.ts) for
endpoint-specific responses. The public page is `/docs/errors`. MCP tool
failures can arrive in an HTTP 200 response. Inspect `isError`, the JSON-RPC
code, and `error.data` for a retry receipt.

## Escalation

| Severity | Definition                             | Who                              |
| -------- | -------------------------------------- | -------------------------------- |
| P0       | API down, billing wrong, data leak     | Page on-call, status page update |
| P1       | Single customer blocked, no workaround | Reply within 4 business hours    |
| P2       | Bug with workaround                    | Reply within 1 business day      |
| P3       | Feature request / docs gap             | Triage weekly                    |

## Refund policy (stub)

The draft covers full refunds for documented platform errors, including
downtime or billing bugs. A confirmed null or low-confidence outcome
uses no trusted allowance. Reconcile any disputed charge separately.
The draft also mentions a pro-rata cancellation refund when requested
within 30 days of an annual plan. Confirm that the contract and plan
exist before offering these terms.

---

Local support procedures reviewed on 23 December 2026. Confirm refund policy with the founder.
