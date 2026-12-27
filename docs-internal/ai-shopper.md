# The AI shopper and its answer

Legibility sends its own AI shopper to online shops and records where it could and could not get on
with buying. This page says what is built for that, what is switched off, and what waits for Krish.

**Why.** On 26 December 2026 Krish asked for Legibility to be rebuilt around a business that fits a
world where one company's AI agent deals with another's. Three rounds of rival ideas were studied
and judged that day. The idea chosen to test is this one: a shop pays to see where AI shoppers stop
on its own site beside its rivals, because a shopper that is stopped appears nowhere in the shop's
own figures. Agents ask for the same record free. It is a test. On 26 December 2026 Krish said yes to three things: building the drawn front page, the shopper's presses at the listed shops, and dropping the older reader's disguise. He has not ruled on the business itself, its price or his goal for Legibility.

**The buyer.** Online sales leads at mid-sized and large retailers that are not on Shopify, and their agencies. Krish settled this on 26 December 2026 in the session that coordinates his growth plan. Asked whether the Legibility growth engine should treat them as its buyer and build its invitation and sales steps for them while it stays on hold, he typed: "yes, treat them as the buyer and build the steps". What counts as a success, the price and what a shop is offered free are not settled.

Each visit keeps the shop software the page runs on as `facts.platform`, and the answer gives it as `platform`: `shopify`, `magento`, `salesforce`, `bigcommerce`, `woocommerce` or `unknown`. A shop is "not on Shopify" only when one of the other four is named. `unknown` means the shopper could not tell.

## What is built

| Part                                                   | Where                                                                                  | State                                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| The shopper                                            | `legibility-worker`, `src/shopper/`, on branch `claude/ai-shopper`                     | Run once by hand on 26 December 2026. No timer                                  |
| The answer for one shop                                | `src/lib/api/shop-visit.ts`                                                            | Built                                                                           |
| `GET /api/v1/can_buy?shop=` and the `can_buy` MCP tool | `src/lib/api/shop-visit.server.ts`                                                     | Shut until `LEGIBILITY_VISITS` says `on`                                        |
| The door the shopper hands its visits in at            | `POST /api/internal/visits`                                                            | Answers only the worker's own job                                               |
| The front page Krish approved on 26 December 2026      | `src/components/shopper/`, `src/lib/shopper-view.ts`, loaded by `src/routes/index.tsx` | Shows only while `LEGIBILITY_VISITS` is on. Until then the homepage check shows |
| The table and its three functions                      | `supabase/migrations/20261226190000_shop_visits.sql`                                   | Written, not applied                                                            |

Nothing here is linked from the site, listed in `public/llms.txt` or offered to an agent.

No shop's name is written in this repository. The page reads its visits from the database, and its tests use made-up shops. The new front page wears the site's black, white and gold look, with the shared header and footer, since 27 December 2026.

**The homepage check keeps a home.** Today's front page holds the free homepage check, the method, the plans and the questions. While `LEGIBILITY_VISITS` is on, all of it is at `/check` (`src/routes/check.tsx`), and a link to `/#check`, `/#pricing`, `/#method` or `/#faq` is sent on to the same part there. While the switch is off, `/check` leads to the front page. Both draw `src/components/home/HomePage.tsx`.

## What the answer says

One shop, one visit, seven steps in order: let in, product named, price shown, buy button found,
basket open to machines, item in the basket, checkout reached as a guest. Each step is open, shut,
unclear or not tried, with the reason in plain words.

- `can_buy` is `no` when a step was shut, `yes` only after a visit that reached the checkout, and
  `not_known` otherwise. The first run pressed nothing, so it can never say yes.
- A shop that was never visited gets "We have not visited this shop. That says nothing about the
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

## Before any of it opens

1. Krish rules on the rest of the business: what counts as a success, its price, what a shop is offered free, and his goal. The buyer is settled. His yes of 26 December 2026 covered the drawn front page, the shopper's presses and the older reader's disguise, and no more.
2. Krish says yes to the database change, and it is applied to the one project.
3. A person opens every page a run called shut and agrees with at least 19 in 20.
4. A lawyer reads the plan to publish results about named shops.
5. The shopper's job gets its own timer in the worker, and hands its visits in each day.
6. Only then is `LEGIBILITY_VISITS` set, and the answer added to `public/llms.txt` and the docs. On that day the line in `vite.config.ts` that keeps `/check` out of `public/sitemap.xml` comes out, and the links to `/#check` in `public/llms-full.txt` change to `/check#check`.
