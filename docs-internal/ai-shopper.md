# The AI shopper and its answer

Legibility sends its own AI shopper to online shops and records where it could and could not get on
with buying. This page says what is built for that, what is open, and what waits for Krish.

**Words.** The pages call it "our test shopper", a computer program. This page and the code keep the
shorter "shopper" and the words open, shut, unclear and not tried. A shop owner never sees those: the
pages say yes, no, not sure and not tested. On 27 December 2026 Krish typed: "Make everything easier to
understand, not cryptic or smart arse in the slightest. Remember the profile of the average human we
are trying to sell to here." Write every sentence a shop owner can see for somebody who knows a basket
and a checkout and has never heard of a crawler, an agent or structured data. Say that a shop's settings
ask assistants to stay out. Never say that they block them.

**Why.** On 26 December 2026 Krish asked for Legibility to be rebuilt around a business that fits a
world where one company's AI agent deals with another's. Three rounds of rival ideas were studied
and judged that day. The idea chosen to test is this one: a shop pays to see where AI shoppers stop
on its own site beside its rivals, because a shopper that is stopped appears nowhere in the shop's
own figures. Agents ask for the same record free. It is a test. On 26 December 2026 Krish said yes to three things: building the drawn front page, the shopper's presses at the listed shops, and dropping the older reader's disguise. He has not ruled on the business itself, its price or his goal for Legibility.

**The buyer.** Online sales leads at mid-sized and large retailers that are not on Shopify, and their agencies. Krish settled this on 26 December 2026 in the session that coordinates his growth plan. Asked whether the Legibility growth engine should treat them as its buyer and build its invitation and sales steps for them while it stays on hold, he typed: "yes, treat them as the buyer and build the steps". What counts as a success, the price and what a shop is offered free are not settled.

Each visit keeps the shop software the page runs on as `facts.platform`, and the answer gives it as `platform`: `shopify`, `magento`, `salesforce`, `bigcommerce`, `woocommerce` or `unknown`. A shop is "not on Shopify" only when one of the other four is named. `unknown` means the shopper could not tell.

## What is built

| Part                                                   | Where                                                                                  | State                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The shopper                                            | `legibility-worker`, `src/shopper/`                                                    | Run by hand on 26 December 2026. No timer                                      |
| The answer for one shop                                | `src/lib/api/shop-visit.ts`                                                            | Built                                                                          |
| `GET /api/v1/can_buy?shop=` and the `can_buy` MCP tool | `src/lib/api/shop-visit.server.ts`                                                     | Open. Shut by setting `LEGIBILITY_VISITS` to `off`                             |
| The door the shopper hands its visits in at            | `POST /api/internal/visits`                                                            | Answers only the worker's own job                                              |
| The front page Krish approved on 26 December 2026      | `src/components/shopper/`, `src/lib/shopper-view.ts`, loaded by `src/routes/index.tsx` | Open. While `LEGIBILITY_VISITS` is `off` the homepage check shows in its place |
| The table and its three functions                      | `supabase/migrations/20261226190000_shop_visits.sql`                                   | Applied on 27 December 2026 with Krish's yes                                   |

The answer is listed by `tools/list` and `/.well-known/mcp.json`, and described in `public/llms.txt` and at `/docs/mcp`.

No shop's name is written in this repository. The page reads its visits from the database, and its tests use made-up shops. The new front page wears the site's black, white and gold look, with the shared header and footer, since 27 December 2026.

**The homepage check keeps a home.** The free homepage check, how it works, the plans and the questions are at `/check` (`src/routes/check.tsx`), and a link to `/#check`, `/#pricing`, `/#method` or `/#faq` is sent on to the same part there. While `LEGIBILITY_VISITS` is `off`, they are the front page again and `/check` leads there. Both draw `src/components/home/HomePage.tsx`.

## What the answer says

One shop, one visit, seven steps in order: let in, product named, price shown, buy button found,
basket open to machines, item in the basket, checkout reached as a guest. Each step is open, shut,
unclear or not tried, with the reason in plain words.

- `can_buy` is `no` when a step was shut, `yes` only after a visit that reached the checkout, and
  `not_known` otherwise. The first run pressed nothing, so it can never say yes.
- A shop that was never visited gets "We have not tested this shop. That says nothing about the
  shop, good or bad." In a test with four AI models on 26 December, a record that held nothing was
  read as praise 60 times in 64. The answer is worded so that it cannot be.
- Every answer carries the limits: one visit, one named shopper, and another agent may be treated
  differently.
- A shop on the `hidden_shops` list is told "We do not give answers about this shop."
- `shut` is kept for what is certain: the shop's own rules, a refusal, or two separate readers finding
  nothing. One reader failing to find a price is `unclear`. The rule is in the worker's `docs/SHOPPER.md`.

## What the shopper will not do

It gives its real name, reads the shop's rules for robots and its terms first, and treats a refusal
as the result. It uses no disguise, no unblocking service and no puzzle solver. Krish said yes on
26 December 2026 to a short list of presses: a cookie box, a first size, the buy button, and taking
the item back out. It never types, signs in, sends a form or pays. The whole list is in the worker's
`docs/SHOPPER.md`.

The reader behind `read_product` used to send a browser's name and could pay an unblocking service
to get past a refusal. Krish ended both on 26 December 2026, and the change is in production.

## Opening day

On 27 December 2026 Krish typed: "approve the database change and switch on the new front page". The
switch is `OPENED` in `src/lib/api/switches.ts`.

Three steps that this page used to ask for first have not been done:

1. No person has opened every page the run called shut. A second program agreed with all 21 of the
   basket answers. The aim is a person who agrees with at least 19 in 20.
2. No lawyer has read the plan to publish results about named shops.
3. The shopper has no timer of its own, so the results stay dated 26 December until somebody runs it.

Krish has not ruled on what counts as a success, the price or what a shop is offered free. The page
says that the paid daily check cannot be bought yet and has no price.

**To take one shop off,** add it to `hidden_shops`. **To shut all of it,** set `LEGIBILITY_VISITS` to
`off` in production and deploy again. Then take the shop tests out of `public/llms.txt` and `/check` out
of the sitemap (`vite.config.ts`).

**What the settings can and cannot do.** Read on the makers' own pages on 27 December 2026: Anthropic
says its programs follow robots.txt, OpenAI says its rules may not apply when a person has asked ChatGPT
to open a page, and Perplexity says its assistant generally ignores them then. The front page says so and
links to all three. If one of them changes its page, change `MAKERS` in
`src/components/shopper/ShopperSections.tsx` and the day beside it.
