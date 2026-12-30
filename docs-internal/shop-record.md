# The shop record, seals and receipts

What a page said, on which day, proved by a clock that is not ours. The daily reading runs in the
private `legibility-worker` repository. This app keeps each finished day, answers questions about
it, and seals pages people send from their own browser.

The free dispute check and one sealed snapshot are the front door after the 29 December 2026 pivot.
Daily sealing, named shop results, lookup sales and the older switches below stay off until Krish
says yes to each part. Off means the route answers "not open", the page answers 404 and the agent
tool is not listed.

| Setting (`on` turns it on)    | What it opens                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `LEGIBILITY_SEALS`            | `POST /api/v1/seal_page` for any account. Internal accounts can use it before |
| `LEGIBILITY_SALE_ANSWER`      | `GET /api/v1/check_sale` and the `check_sale` MCP tool. Free, no key          |
| `LEGIBILITY_READ_RECEIPTS`    | A `receipt` with every delivered product read                                 |
| `LEGIBILITY_LOOKUP`           | `/lookup`, and the sealed pages sold there                                    |
| `LEGIBILITY_DAILY_SEAL`       | Daily sealing of the starter set of 50 shops                                  |
| `LEGIBILITY_NAMED_RECORD`     | Public pages that name shops and show their sealed results                    |
| `LEGIBILITY_EVIDENCE_BILLING` | The 299 USD evidence subscription, with `STRIPE_EVIDENCE_PRICE_ID`            |

Two parts are open and have a switch that shuts them: the made-up practice shops
([practice-street.md](./practice-street.md)), and the free answer about where our test shopper
stopped ([ai-shopper.md](./ai-shopper.md)). The page that showed those tests left the site on 29 December 2026.

`/receipt/<id>` and `/sealed/<id>` have no switch. They answer only an ID that exists, and ask
search engines to leave them alone.

## What is kept

| Table                      | Holds                                                                    |
| -------------------------- | ------------------------------------------------------------------------ |
| `kept_days`                | One finished day: its seal, the outside clock's reply, the list of pages |
| `kept_rows`, `kept_words`  | What one page said that day, as the exact line that was fingerprinted    |
| `page_seals`, `seal_lists` | Sealed statements, and the daily list that covers many of them at once   |
| `hidden_shops`             | A shop that asked us to stop. Its days are never shown or sold           |
| `asked_pages`              | Pages asked about that we do not read yet, at shops we do. Kept 30 days  |
| `sale_checks`              | One line a sale answer, with a keyed digest of the address. Kept 90 days |
| `sealed_orders`            | One order for one sealed day, or for every sealed day of one page        |

Service role only. Triggers refuse a change to a kept day or a sealed statement.

Anybody can cause a line to be written, so each kind has a limit in the database: 1,000 sale
answers a day for one caller, and 200 page seals a day for one account.

## How a day arrives

The daily job in `legibility-worker` calls `GET /api/internal/record` to learn which days are
missing, then posts them oldest first. It proves who it is with the signed note GitHub gives that
one workflow on `main`, so there is no shared secret (`github-note.server.ts`). `openDay` checks
the outside clock's signature against DigiCert's pinned root key, the seal's fingerprints of every
file and the list of pages. `keep_day` then refuses a day whose seal does not name the day before.
A day with no outside signature is kept and can be looked up. It is never sold.

## What a seal proves

- The outside clock signed the statement at that time, so it existed by then and has not changed.
- For a read or a kept day, Legibility opened the page itself.
- For the browser button, a person sent it. The statement says so. The picture and the page stay
  on that person's computer, and only their fingerprints are sent. It does not prove the page was
  not altered in that browser first.

An answer gives days, prices and the page's own words. It never says a sale is false or unlawful.

## Before turning a part on

- Krish says yes to that part, by name, at that moment.
- `/privacy` says what that part keeps: a sealed page's address, title and prices, and for the
  look-up a digest of the asker's address and the page they asked about.
- `LEGIBILITY_LOOKUP` also needs a Stripe account that can take a card, a lawyer's view on selling
  the record, and one real order paid and refunded in Stripe's test mode.
- Add the live part to `public/llms.txt`, `/docs` and `api.md`. None of them mention it before.

## When a shop asks us to stop

Follow [the takedown runbook](./ops.md#takedown-received). With approval, add the shop to
`hidden_shops` and take it out of the shop list in `legibility-worker`. Its days stop being shown
and sold at once. The kept lines stay, because every later seal rests on them.

---

Last reviewed: 2026-12-25.
