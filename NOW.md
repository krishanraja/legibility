---
repo: krishanraja/legibility
product: Legibility
as_of: 2026-12-29
head: 42e5a00
lifecycle: beta
production_url: https://legibility.io
state_doc: docs/OUTSTANDING.md
history_log: docs/history/LOG.md
truth_files: []
# prettier-ignore
authority_order: [docs/NORTH_STAR.md, public/llms.txt, public/llms-full.txt, README.md, docs-internal/README.md, docs/KILL-CRITERIA.md, docs/OUTSTANDING.md]
steward: https://github.com/krishanraja/ai-harness/blob/main/docs/steward/RUNBOOK.md
# prettier-ignore
never_publish: [any credential or the name of any secret, the Supabase project ids old and new, the Stripe account id and webhook endpoint ids, the Vercel protection bypass secret, any buyer wallet address, the auth email sender address, any named design partner or prospect]
---

# Legibility: where it is right now

## What it is

Legibility is an independent, time-stamped witness of what an online shop page showed: the price, stock, shipping, return policy and checkout terms a person could read, and the facts an AI shopping agent could take from the same page. A free check at `/check` compares those two views and can keep one sealed snapshot. The older readiness check, the shopper tests, the product API and x402 pay-per-call remain in the code. x402 is parked. Named shop results stay behind a switch that is off, because a lawyer's read is still pending. This repository is the TanStack Start app on Vercel with a Supabase data layer; the extraction runs in the separate `krishanraja/legibility-worker` deploy (`README.md`, "Architecture"). Legibility is a Mindmaker LLC company (`a7709ac`).

## Who it is for and why it matters for Mindmake

The buyer is a payments, fraud or operations lead at a mid-sized or large retailer that is not on Shopify, and the people who answer card disputes for them. The API is also for agents and dispute platforms that need a dated record. The North Star is paid evidence-record subscriptions (`docs/NORTH_STAR.md`). Pay-per-call is parked.

What it proves for Mindmake: Krish sees a shift (assistants reading pages instead of people) and makes it measurable while it still counts, with every published figure carrying its method and its limits. Angles a writer can use:

- **A number on the page can only be one that was measured.** The calibration figures (n=63, precision 1.0 at the 0.7 gate, Wilson lower bound 0.832) are read from `src/data/calibration.json`, which is generated from stored evaluation runs, and CI fails if the two disagree (`272023a`; `public/llms.txt`).
- **The commit log is the decision record, corrections included.** A commit quoted the wrong split of the cohort; the next commit corrected it, because "the error is confined to the commit message, which in this repo is the decision record" (`b138f35`).
- **Gates that never fired.** Two database checks in CI had been written, reviewed and merged and had never run, because of a scoping mistake in their condition. "A gate that cannot fail is not a gate" (`f9dbcf7`).
- **The terms stopped promising an invoice nobody sends** (`29b248b`).

Objection it answers: "AI product data is guesswork." Legibility returns `product: null` at low confidence rather than a guess, and a null read costs the caller nothing (`README.md`, "Honest scope" and "Billing").

## Where it is right now (as of 2026-12-29)

<!-- north-star-state {"week_of":"2026-12-29","week_target":0,"current":null,"current_as_of":"2026-12-29","current_source":"evidence_plans not yet applied in production","urgency":4,"urgency_reason":"the new number cannot be measured until the table is applied and a payment can complete","internal_roster_verified":false} --> **North Star number: U4, nobody can measure it yet.** Paid evidence-record subscriptions: unmeasured. The table is in this change and is not applied in production. Checkout for the 299 USD plan is wired and shut.

<!-- production-counts {"as_of":"2026-12-29","week_of":"2026-12-28","weekly_builders":0,"trusted_reads_30d":0,"cached_under_0_0005_30d":0,"cached_share_pct":null} --> **Read for the sibling repositories (2026-12-29 UTC, labelled internal accounts left out).** Weekly builders, accounts with a trusted read this week: 0. Trusted reads with a cache hit and complete worker estimates totalling under $0.0005, last 30 days: unmeasured, because there were no trusted reads.

Lifecycle: beta. `README.md` says "Status: live" and "Private beta": the app serves at legibility.io, but no card payment can complete and x402 is off.

Live and recorded as verified:

- The README, API notes, llms.txt, docs pages, quality manual, internal readme, NOW and AGENTS guidance now describe the evidence record, the free tools, and the switches that stay off. (2026-12-29)
- The front page, /check and a sample evidence pack now present Legibility as a dated record of what a shop page showed. Checkout stays closed. Named shops stay off the public pages. (2026-12-29)
- Agents can call dispute_check and get_evidence over MCP, and the same work over REST at /api/v1/dispute_check and /api/v1/evidence. x402 stays parked. Product reads still need a key. (2026-12-29)
- The product pivot is in this branch. The free dispute check, sealed captures, evidence packs, daily sealing behind a switch, named results behind a switch, and the 299 USD subscription behind configuration are built. The capture table is not applied in production. Daily sealing, named results and checkout stay off. (2026-12-29)
- The weekly check of twenty shop and news homepages now has a second chance on Thursday, on the branch `claude/busy-ramanujan-fjkg8q` and not yet live. The public results say that the check is made once a week, on Monday, so Thursday's run looks first: if Monday's reading is there and matches the stored results, it ends without visiting a site and says so in its log. If Monday's is missing or failed, it takes the week's reading. The two failures behind the withheld results were read again in the run logs. The run of 23 December stopped because zara.com would not show its robots.txt file. The twice-daily check has failed since because nytimes.com is stored as readable, from 16 November, while every later run found it blocked. The code for both was corrected on 22 and 27 December, and no sweep has run since. Also in this change: a page that asks for payment (HTTP 402) is recorded as that and never paid; a robot check sent with HTTP 202 and an empty page are named; the basket check no longer asks a shop again at its www address after the shop turned it away; and a product name search that did not answer now returns `search_unavailable`, not an empty result, and is never counted as a trusted read. The documents no longer describe the paid fallback for shops that turn us away, which the worker dropped on 26 December. The North Star number did not move. (2026-12-28)
- Krish typed "yes, build the instant basket check" on 28 December 2026. After seeing pictures of it he typed "Yes to all" to switching it on, opening the pull request and merging it once its checks pass. The box on the front page now tells the owner of any shop, on the spot and free, whether their website settings ask AI assistants to stay out of the basket or the checkout. It opens one file at the shop and saves nothing. Tried on 40 well-known retailers, it could answer for 22; the other 18 refused our program or did not answer, and their owners can paste the file in. Set beside the full tests of 26 December, it agreed at all 26 shops where the basket's address was known. The new front page with 31 tested shops has been live since 27 December 2026. The three things still missing on opening day are still missing: a person looking at the results by eye, a lawyer's read of publishing results about named shops, and a timer for the test shopper. (2026-12-28)
- Krish typed "approve the database change and switch on the new front page" and then "Make everything easier to understand, not cryptic or smart arse in the slightest" on 27 December 2026. The database change is applied and the 31 results of 26 December are loaded; nobody can see them yet. Every page a shop owner sees is rewritten in plain words, and the switch is turned on in the code of this branch. The page opens when this branch is merged. Three things from our own list have not happened: a person looking at the results by eye, a lawyer's read of publishing results about named shops, and a timer for the test shopper. (2026-12-27)
- The practice street, five made-up shops where an AI agent does a shopping errand with pretend money, opened at https://legibility.io/practice on 27 December 2026 with Krish's yes. It is in the menu, the footer, the sitemap and llms.txt. A reviewer who did not build it would judge an agent by its receipt, and four AI agents have done errands on it. Using it is practice and never counts as a trusted read. (2026-12-27)
- Legibility has a proposed new business, and its first parts are in the main code, switched off, with Krish's yes of 27 December 2026 to merging them and putting them live. The proposal: Legibility sends its own AI shopper to online shops, records where it could and could not get on with buying, gives agents that record free, and charges a shop to see its own results beside its rivals'. Krish has not ruled on what counts as a success, the price or his goal. The shopper is in `legibility-worker` (pull request 30, merged 26 December 2026) and nothing runs it on a timer. It ran twice by hand that day: of 30 shops visited, 19 stopped it at the basket by their own rules for robots, the buy button was pressed at 5, and no checkout was reached. The free answer for agents, `can_buy`, and the drawn front page are built behind `LEGIBILITY_VISITS`, which is off; the deal checks are shut behind `LEGIBILITY_DEALS`. The shop record tables are applied and 26 December is stored ([the plan](../docs-internal/ai-shopper.md)). Open to everybody: the MCP server's 2026-07-28 revision, beside the older ones. (2026-12-26)
- The "Production reader count" check has failed on the public index since 23 December because one site's stored result is out of date: the old sweep dropped a return to an earlier result. The writer was corrected on 22 December, but no sweep has finished since, because one site that refuses its robots.txt stopped the whole run. The sweep now records such a site as inconclusive, does not request its page, and counts it towards the same limit of five in twenty. The check itself is unchanged. (2026-12-27)
- **An agent cannot pay today, and the MCP Registry does not list the server (public reads, 2026-12-21).** A registry search for "legibility" returns nothing; `/api/health` says `x402: off`, and a call without a key is now told how to get a free one (it was asked to pay the zero address until 2026-12-22); no card payment can complete. An API key on the Free plan is the one path open.
- All four tools, key auth, trusted-read metering, per-plan quota, the dashboard, Stripe checkout wiring and the MCP server at `/api/mcp` (`README.md`); the answer hub at `/answers` (`docs/ANSWER-HUB.md`) and the public errors and rate-limits pages are checked by tests against the code (`README.md`; `346c1c3`). The free domain check, the cohort index and the `/why` pages; the index reads one row per domain, newest reading each, since `10bf892`. The weekly sweep runs on a GitHub runner on Mondays (`.github/workflows/sweep.yml`); the run of 2026-12-21 succeeded (GitHub Actions readback). Magic-link sign-in sends again (Supabase auth readback, 23 Oct). CI on `main` passed on 2026-12-20 (GitHub Actions readback).

Built but not live:

- x402 is built for Base Sepolia only and is off in production: it needs a payee address, then a funded buyer wallet, then mainnet (`docs/OUTSTANDING.md`). Metered overage is measured but not reported to Stripe. The worker's Bright Data fallback is configured (read 2026-11-15) with no recorded trusted read of a hard retailer (`README.md`, "Honest scope").

Broken, blocked or waiting:

- **No checkout can complete.** The live Stripe account reports card payments inactive, which only Stripe onboarding can clear (`docs/OUTSTANDING.md`; `8a9e7ea`). Also waiting: Exa credits for fuzzy-name resolve, and rotation of exposed secrets ("Founder actions").

## What changed recently

- 2026-12-27 The plain buttons take a white border on a black band, and those with no fill take white or gold words there. A test holds every kind of button to it.
- 2026-12-26 Nineteen business ideas were studied in three rounds on 26 December and all but two were rejected by their own judges. The lesson was to start from money already being spent and to try the idea for real before building around it. The research library has no shelf for Legibility, so the write-up is kept in `legibility-worker` under `docs/history/` for now.
- 2026-12-25 The state line no longer grades the number. It gives the level, the reading against this week's target and the distance to it. Only the reader and its test changed (`scripts/production-readers.mjs`).

## What is next and what is waiting on Krish

- Next (2026-12-29): Apply supabase/migrations/20261229180000_shop_captures.sql to the project named in supabase/config.toml.
- **Parked: x402.** Pay-per-call stays in the code and stays off. It is no longer the North Star. Do not set `X402_RECIPIENT` unless Krish reopens that path.
- **Evidence subscription (Krish):** finish Stripe onboarding, create the 299 USD monthly price, set `STRIPE_EVIDENCE_PRICE_ID`, then set `LEGIBILITY_EVIDENCE_BILLING=on`. Do not create live Stripe objects from a session.
- **Named shop results (Krish):** leave `LEGIBILITY_NAMED_RECORD` off until a lawyer has read the plan to publish results about named shops.
- **Daily sealing (Krish):** set the repository variable and the production setting `LEGIBILITY_DAILY_SEAL` to `on` only after the migration is applied.
- **Open the Founding 200 page (Krish):** create the Turnstile keys (`docs-internal/ops.md`, "Open the Founding 200 page"). Until then it refuses every run.
- **Publish one answer (any session):** the first candidate in `docs/answers-backlog.md`. It clears the red weekly job and gives assistants something new to cite.
- **Compare the reader with the dashboard (Krish or a session with admin sign-in):** the scheduled 0 of 2026-12-21 has not been checked against the weekly count on `/dashboard/metrics`.
- Give the growth export a dedicated token, so rotating the engine's Control Center bearer cannot break it (`docs-internal/ops.md`, "Growth export token").
- Mark `generate_lead`, `sign_up` and `test_run` as key events in Google Analytics admin.
- Confirm or change A8's defaults (5,000 reads, the clock from the grant, Free from day 30, automatic Founding 200 trials off).
- Add the growth engine, CI, demo and smoke accounts to the internal list as each is created (`/dashboard/metrics`); today it holds only his own.
- Proposed for Krish, since only he edits `docs/NORTH_STAR.md`: its line "Its weekly measure stays the trusted-reads North Star metric in `docs/KILL-CRITERIA.md`" should cite `northstar_weekly_keys()`, which is what the number counts; the metric in `docs/KILL-CRITERIA.md` is now named the kill metric, a looser per-account measure.
- Activate card payments on the live Stripe account (only Stripe onboarding can clear it), then allow the live canary that closes the last billing gaps and turns on metered overage (`docs/OUTSTANDING.md`).
- Rotate the exposed secrets named in `docs/OUTSTANDING.md` and `docs/security-rotation.md`.
- Page-reading (Firecrawl) and web-search (Parallel) keys sit in the project's edge function secrets, unused; nothing is adopted until the worker's weak pages are listed and measured.
- Fund Exa for fuzzy-name resolve; line up 2 to 3 design partners; counsel review of `/terms` and `/privacy`; the paid GA decision (`docs/OUTSTANDING.md`).
- Rewriting the GTM playbook for the new buyer is "a commercial judgement about who this is sold to" and waits on Krish (`docs/gtm/README.md`).
- Add the GitHub Actions secret for the Vercel protection bypass (`docs/OUTSTANDING.md`).
- **Hard retailers (any session):** read one Apple, one Nike and one Lego product through the API and record confidence, method and cost, so the public copy and the worker can say the same thing (`docs/OUTSTANDING.md`).
- North Star check (2026-12-29): recalibration proposed. Paid evidence-record subscriptions replace trusted reads, and the new number is unmeasured.

## Read next

1. `docs/NORTH_STAR.md`: the ambition, read every session. Only Krish changes it.
2. `public/llms.txt` and `public/llms-full.txt`: the current, CI-gated statements of what exists; where `docs/gtm/` disagrees with them, they win (`docs/gtm/README.md`).
3. `README.md`: the developer front door: tools, auth, billing and honest scope.
4. `docs-internal/README.md`: the routing table to the role docs (engineering, data model, API, billing, ops, security, legal).
5. `docs/KILL-CRITERIA.md`: the kill metric and the kill floor.
6. `docs/OUTSTANDING.md`: what still needs a human action.
7. `docs/ANSWER-HUB.md`: how the answer hub is written and kept.

## Do not trust

- `docs/gtm/`: superseded in part on its own banner (written 2026-07-06 for the developer buyer); its audience and messaging are history. The banner's line that the cohort index "has never been run" was overtaken on 2026-09-23 (`bb892ba`).
- `docs/AUDIT-2026-08-06.md`, `docs/AUTONOMOUS-HARDENING-PLAN.md` and `docs/PHASE-0-RECONCILIATION.md`: point-in-time records from 2026-08-06, written before the database move and the repositioning; current state is in `README.md` and `docs/OUTSTANDING.md`.
- `docs/security-rotation.md`'s queue "as of 2026-07-05": the open rotation is tracked in `docs/OUTSTANDING.md`.
- Comments in the applied migrations under `supabase/migrations/` still name the old Supabase project; they are history and are not edited once applied. Apply new migrations only to the project named in `supabase/config.toml`.
- `public/llms.txt`, the site pages and one answer still say the Bright Data unblocker is switched off; the worker's production environment has it configured (read 2026-11-15). The free check uses one plain request, so the statement holds there, not for the API. The hard-retailer reads above settle what to say.
- The repository's homepage field on GitHub points at `plinth-tan.vercel.app`, which is dead (404 on 2026-12-21). The site is https://legibility.io; Krish changes the field in the repository settings.
