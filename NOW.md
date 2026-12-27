---
repo: krishanraja/legibility
product: Legibility
as_of: 2026-12-27
head: b46c9f5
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

Legibility measures whether a machine can read a website, and records why when it cannot (`public/llms.txt`). It offers a free check of any one domain at legibility.io, publishes an index over a fixed cohort of twenty well-known retail and news sites at `/readability`, and explains each of the closed set of reasons a page can fail at `/why`. The same reading engine is sold as typed product data for software agents: one call turns a product URL, a GTIN barcode or a fuzzy product name into a typed product with per-field confidence, a price band and the per-call cost in the response, over REST and MCP, paid with an API key or per call in USDC over x402 (`README.md`). This repository is the TanStack Start app on Vercel with a Supabase data layer; the extraction runs in the separate `krishanraja/legibility-worker` deploy (`README.md`, "Architecture"). Legibility is a Mindmaker LLC company (`a7709ac`).

## Who it is for and why it matters for Mindmake

Two buyers, per the repo. The front page is "written for a commercial buyer, not a developer": the commercial owner of a catalogue whose site AI assistants cannot read, so the assistant answers from a marketplace or a competitor and the brand never sees the visit (`docs/gtm/README.md`; `public/llms.txt`). The API is for developers building agents that need product facts they can gate on (`README.md`). The North Star is about the second: agents paying per call on mainnet (`docs/NORTH_STAR.md`).

What it proves for Mindmake: Krish sees a shift (assistants reading pages instead of people) and makes it measurable while it still counts, with every published figure carrying its method and its limits. Angles a writer can use:

- **A number on the page can only be one that was measured.** The calibration figures (n=63, precision 1.0 at the 0.7 gate, Wilson lower bound 0.832) are read from `src/data/calibration.json`, which is generated from stored evaluation runs, and CI fails if the two disagree (`272023a`; `public/llms.txt`).
- **The commit log is the decision record, corrections included.** A commit quoted the wrong split of the cohort; the next commit corrected it, because "the error is confined to the commit message, which in this repo is the decision record" (`b138f35`).
- **Gates that never fired.** Two database checks in CI had been written, reviewed and merged and had never run, because of a scoping mistake in their condition. "A gate that cannot fail is not a gate" (`f9dbcf7`).
- **The terms stopped promising an invoice nobody sends** (`29b248b`).

Objection it answers: "AI product data is guesswork." Legibility returns `product: null` at low confidence rather than a guess, and a null read costs the caller nothing (`README.md`, "Honest scope" and "Billing").

## Where it is right now (as of 2026-12-27)

<!-- north-star-state {"week_of":"2026-12-21","week_target":43,"current":0,"current_as_of":"2026-12-27","current_source":"production_readings, external keys with trusted reads only, UTC","urgency":5,"urgency_reason":"under 40% two weeks running","internal_roster_verified":false} --> **North Star number: U5, needs a new route.** Production agents making trusted reads this week: 0 against 43, 43 to go (external keys, measured 2026-12-27 UTC). Fixture exclusions rely on labels. The internal list has no independent check.

<!-- production-counts {"as_of":"2026-12-27","week_of":"2026-12-21","weekly_builders":0,"trusted_reads_30d":0,"cached_under_0_0005_30d":0,"cached_share_pct":null} --> **Read for the sibling repositories (2026-12-27 UTC, labelled internal accounts left out).** Weekly builders, accounts with a trusted read this week: 0. Trusted reads with a cache hit and complete worker estimates totalling under $0.0005, last 30 days: unmeasured, because there were no trusted reads.

Lifecycle: beta. `README.md` says "Status: live" and "Private beta": the app serves at legibility.io, but no card payment can complete and x402 is off.

Live and recorded as verified:

- Krish typed "approve the database change and switch on the new front page" and then "Make everything easier to understand, not cryptic or smart arse in the slightest" on 27 December 2026. The database change is applied and the 31 results of 26 December are loaded; nobody can see them yet. Every page a shop owner sees is rewritten in plain words, and the switch is turned on in the code of this branch. The page opens when this branch is merged. Three things from our own list have not happened: a person looking at the results by eye, a lawyer's read of publishing results about named shops, and a timer for the test shopper. (2026-12-27)
- A link drawn as a button can now stand on a black band and be read. Before this, the rule that paints links gold on black beat the button's own colours, so a gold button would have shown gold words on gold. No page does that today, so no live page changes: 38 public pages of legibility.io were compared with the old and the new stylesheet at four widths and matched to the pixel. The North Star number did not move and this work was not meant to move it. (2026-12-27)
- The practice street, five made-up shops where an AI agent does a shopping errand with pretend money, opened at https://legibility.io/practice on 27 December 2026 with Krish's yes. It is in the menu, the footer, the sitemap and llms.txt. A reviewer who did not build it would judge an agent by its receipt, and four AI agents have done errands on it. Using it is practice and never counts as a trusted read. (2026-12-27)
- The restyled front page is merged (pull request 130) and live in the code, still switched off. Checked on the live site after the merge: the homepage is served, `/check` leads to `/`, and `/check` is not in the sitemap. (2026-12-27)
- The switched-off front page that shows where the AI shopper stopped now wears the site's black, white and gold look, with the shared header and footer. Today's homepage check, plans and questions get their own address, /check, for the day that page opens, so nothing is lost; until then /check leads to the front page. With the switch off, the live homepage is unchanged. On the working branch, not merged. (2026-12-27)
- Legibility has a proposed new business, and its first parts are in the main code, switched off, with Krish's yes of 27 December 2026 to merging them and putting them live. On 26 December 2026 Krish said yes to three things: building the drawn front page, the shopper's presses at the listed shops, and dropping the older reader's disguise. Later that day, in the session that coordinates his growth plan, he settled the buyer: online sales leads at mid-sized and large retailers not on Shopify, and their agencies. He has not ruled on what counts as a success, the price or his goal. The proposal: Legibility sends its own AI shopper to online shops, records where it could and could not get on with buying, gives agents that record free, and charges a shop to see its own results beside its rivals'. The shopper is in `legibility-worker`, merged to its main branch on 26 December 2026 as pull request 30 with Krish's yes. Nothing runs it on a timer. It ran twice by hand that day at the shops the daily record reads. With pressing on, of 30 shops visited, 19 stopped it at the basket by their own rules for robots, the buy button was pressed at 5, and no checkout was reached. One item was left in a basket at one shop, in a session that has ended. The free answer for agents, `can_buy`, and the drawn front page are built here behind `LEGIBILITY_VISITS`, which is off, and the database change is written and not applied ([the plan](../docs-internal/ai-shopper.md)). The deal checks built earlier the same day are here too, shut behind `LEGIBILITY_DEALS`. What is open to everybody is the MCP server's 2026-07-28 revision, beside the older ones. Separately, the older product reader now gives its real name and uses no unblocking service: that change is merged in `legibility-worker` and in production. The shop record tables were added with Krish's yes and 26 December is stored, so the line in NOW.md saying nothing is stored is out of date. (2026-12-26)
- The "Production reader count" check has failed on the public index since 23 December because one site's stored result is out of date: the old sweep dropped a return to an earlier result. The writer was corrected on 22 December, but no sweep has finished since, because one site that refuses its robots.txt stopped the whole run. The sweep now records such a site as inconclusive, does not request its page, and counts it towards the same limit of five in twenty. The check itself is unchanged. (2026-12-27)
- The site wears the look Krish approved from pictures on 25 December 2026: black, white and gold, Encode Sans, square corners, and the site's address as a real Code 128 barcode across the top of the homepage. The public pages, the signed-in dashboard and the look-up, receipt and sealed pages that arrived on main are all done. An independent review's findings are fixed. It is on the branch `claude/venture-look`, merged up to main at b46c9f5, and is not live. A decoder read the homepage barcode back from screenshots at 320 to 1920 pixels wide. With the fonts held back, no public page moved by more than 0.0143 at 1440 or 390 wide. The dashboard was looked at with a mocked session and the sealed pages with invented rows. This change does not itself move the weekly reads number: Krish asked for it directly, and no outside agent is nearer the API because of it. (2026-12-25)
- Built and switched off: keeping each finished day of the shop record, a free answer to whether a sale is a real saving, a sealed receipt with every read, sealing a page sent from a person's own browser, and a page to look up a past day and buy it sealed. No public part is open. This moves no outside read yet; the free sale answer is the part meant to bring outside agents, and it needs his yes by 31 January. (2026-12-25)
- The homepage checker and the weekly sweep no longer pass a page about one product whose price or stock a machine cannot use. It stops broken product JSON, a missing or unusable price, a highPrice below the lowPrice, a missing stock status, and a price that disagrees with the page's own price tag. A list of products is left alone. Asked for by Krish on 25 December. (2026-12-25)
- The production reader now names the five urgency levels in the North Star state line with the fleet's new words: on pace, nearly there, part way, a long way to go, needs a new route. Below the week's target it also says how many agents are still to go. The levels, their bands, the target and the JSON a machine reads are unchanged. The state line itself changes at the reader's next scheduled run. (2026-12-25)
- **An agent cannot pay today, and the MCP Registry does not list the server (public reads, 2026-12-21).** A registry search for "legibility" returns nothing; `/api/health` says `x402: off`, and a call without a key is now told how to get a free one (it was asked to pay the zero address until 2026-12-22); no card payment can complete. An API key on the Free plan is the one path open.
- All four tools, key auth, trusted-read metering, per-plan quota, the dashboard, Stripe checkout wiring and the MCP server at `/api/mcp` (`README.md`); the answer hub at `/answers` (`docs/ANSWER-HUB.md`) and the public errors and rate-limits pages are checked by tests against the code (`README.md`; `346c1c3`).
- The free domain check, the cohort index and the `/why` pages; the index reads one row per domain, newest reading each, since `10bf892`. The weekly sweep runs on a GitHub runner on Mondays (`.github/workflows/sweep.yml`); the run of 2026-12-21 succeeded (GitHub Actions readback). Magic-link sign-in sends again (Supabase auth readback, 23 Oct). CI on `main` passed on 2026-12-20 (GitHub Actions readback).

Built but not live:

- x402 is built for Base Sepolia only and is off in production: it needs a payee address, then a funded buyer wallet, then mainnet (`docs/OUTSTANDING.md`). Metered overage is measured but not reported to Stripe. The worker's Bright Data fallback is configured (read 2026-11-15) with no recorded trusted read of a hard retailer (`README.md`, "Honest scope").

Broken, blocked or waiting:

- **No checkout can complete.** The live Stripe account reports card payments inactive, which only Stripe onboarding can clear (`docs/OUTSTANDING.md`; `8a9e7ea`). Also waiting: Exa credits for fuzzy-name resolve, and rotation of exposed secrets ("Founder actions").

## What changed recently

- 2026-12-27 The plain buttons take a white border on a black band, and those with no fill take white or gold words there. A test holds every kind of button to it.
- 2026-12-26 Nineteen business ideas were studied in three rounds on 26 December and all but two were rejected by their own judges. The lesson was to start from money already being spent and to try the idea for real before building around it. The research library has no shelf for Legibility, so the write-up is kept in `legibility-worker` under `docs/history/` for now.
- 2026-12-25 Tokens, fonts, header, footer, homepage, check result, index, findings, answers, docs, legal pages, sign-in dialog, the eight dashboard pages with their admin lists, the look-up, receipt and sealed pages, the 404 and error pages, icons, social cards and the check-result email. Two 7KB cuts of Encode Sans sit inside the stylesheet, so lines break the same way before and after the full font arrives (`scripts/build-stand-in-fonts.py`). Inter, JetBrains Mono and Instrument Serif are gone, so `font-rule.json` excuses nothing. The two earlier logo renditions made for the site are deleted. The four sign-in email files are prepared and point at a new logo file. The hosted templates are unchanged. `docs-internal/design.md` is rewritten for the new colour, type, logo, barcode and dashboard rules.
- 2026-12-25 Run over 590 saved pages from public shops, the rule stopped 43, all on five shops whose faults had been confirmed by hand, and raised no other alarm. None of the 9 index homepages that answered a plain request changed. The public box still takes a domain and reads its homepage, so product pages are not checked for visitors yet. The rule cannot see markup a script adds later, or a stock message only a shopper sees.
- 2026-12-25 The state line no longer grades the number. It gives the level, the reading against this week's target and the distance to it. Only the reader and its test changed (`scripts/production-readers.mjs`).
- 2026-12-24 The current documents were checked against the code and corrected. The worker's refusal of unsafe offers and its one-hour limit on cached prices are described in one place, `docs-internal/legibility-operations.md`, and migration 20261222010000 is recorded as applied. The 500-character rule of the homepage check now has a test on both sides of the line.
- 2026-12-23 A pull request that adds a font Krish banned now fails CI (`05356e2`, #116). "The list, the exception test and the check live in ai-harness; this calls it." A banned font already in use stays until its replacement is approved, so no look changes. Ruling (Krish, 2026-12-23): the commonplace AI fonts are banned in every repository unless used in a way that does not look cliched.
- 2026-12-22 Dependencies were updated within range, from 46 advisories to 2 moderate ones in the linter. Migration 20261222010000 (takedown marker, index view rights) is written and tested but not applied; Krish applies it.
- 2026-12-21 The current documents were checked against the code, the live site and GitHub. Corrected: x402 described as live, the Bright Data fallback as off, the worker's old flag name, a Custom plan with Slack and an SLA that does not exist, and DNS "still propagating". `docs/OUTSTANDING.md` now opens with the three doors to clear first.
- 2026-12-20 Weekly builder accounts and external production keys are separate measures. The UTC reader uses the existing production-key definition and ladder.
- 2026-12-20 Six docs tests passed against the quickstart and MCP entry paths. No authenticated production read was made.
- 2026-12-19 answers-weekly.yml gained a stall check (scripts/answers-brief.ts --check-stall) so a frozen hub shows red instead of green.

## What is next and what is waiting on Krish

- Next (2026-12-27): Krish says whether this branch may be opened as a pull request and merged, which puts the new front page live.
- **Turn x402 back on (Krish):** set the payee address `X402_RECIPIENT` in Vercel, Production, and redeploy. Proof: `/api/health` says `x402: configured`. Then drip a little Base Sepolia USDC to a buyer wallet for the first on-chain `200` (`docs/OUTSTANDING.md`); mainnet settlement is what the North Star needs.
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
- North Star check (2026-12-27): holds.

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
