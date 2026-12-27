# History log

Newest first. Entries are written by the docs steward (see the steward link in
NOW.md) and by humans doing the same job by hand. Nothing in this file
describes current behaviour; NOW.md and the state doc do.

## 2026-12-27

- reconciled at `b46c9f5`: NOW.md re-stamped (head, as_of). The commits since `13fb0d1` were the canon block sync (#124) and a refresh of the production counts; no other document changed. Audit fixes `too_long` and `where_too_many`: four bullets rolled here from "Where it is right now" and two from "What changed recently".
- rolled from NOW.md: The two lines in the North Star file that say which of Krish's goals this project helps, and what the project is for, were made plain sentences; the North Star, number, target and date unchanged. The North Star file also names the goal this repository serves. (2026-12-25)
- rolled from NOW.md: `docs/QUALITY_MANUAL.md` sets the bar, the check, the judge and the next step for each live part. CI checks its paths and commands on every pull request, and fails when the README, `public/llms.txt` or the confidence answer no longer states the stored evaluation's figures. (2026-12-24)
- rolled from NOW.md: Fixed on main since 2026-12-22: a refused usage row is retried and logged on every route, a failed key or quota lookup is a 503 and never "unknown key" or "quota used", a checkout Stripe cannot confirm is redelivered instead of stored as Free, x402 takes a payment only for a trusted read and never quotes the zero address, the free check inspects every redirect, a site that changes back is stored by the next weekly sweep, and the production reader now also counts weekly builders, the cached share and anyone waiting on a takedown. (2026-12-22)
- rolled from NOW.md: 2026-12-15 Answer and /why pages have Markdown copies with the same words, so assistants can read and cite them; this helps developers find the API but does not move the production-agent count directly.
- rolled from NOW.md: 2026-12-11 the fleet's weekly branch sweep was added (`aab068d`, #96): a scheduled workflow (`.github/workflows/branch-sweep.yml`) that deletes branches whose work is already on main and lists the rest. The same day the canon block in `AGENTS.md` was synced to v2026.12.10.9 (`57b4b5f`, #95). No product code changed.

## 2026-12-26

- reconciled at `13fb0d1`: NOW.md re-stamped (head, as_of). The commits since `feacc58` (the shop record built and switched off, the product-page price and stock rule, the urgency wording, the North Star goal lines) were already closed out in NOW.md by their own sessions and match the digest; no other document changed.

## 2026-12-25

- reconciled at `feacc58`: NOW.md re-stamped (head, as_of). Audit fix `where_too_many`: three bullets rolled here from "Where it is right now".
- rolled from NOW.md: App #115 and worker #15 are live with all 51 migrations. Health and access checks passed. The reader refreshed counts but withheld the inconsistent homepage index. The recovery sweep stopped on an unverified robots policy without writing. (2026-12-23)
- rolled from NOW.md: Candidate only. Local checks covered recovery, sandbox activation, source restrictions, expiry and replay. Owners can compare dated homepage readings and copy a developer note. The signed-in walkthrough passed in Chromium, Firefox and WebKit. All four local database scenarios and the paired offer replay passed. No production migration or deployment. (2026-12-23)
- rolled from NOW.md: The answer hub weekly job now fails when the newest post is older than 21 days; it had gone green four Mondays running while reissuing the same three candidates (issues #77, #88, #90, #99) and no post was published after 2026-10-21. It failed as designed on 2026-12-21 and stays red until a post ships. (2026-12-21)

## 2026-12-22

- reconciled at `4beb01f`: NOW.md re-stamped (head, as_of). Audit fix `where_too_many`: "Where it is right now" cut by merging neighbours and rolling three bullets here.
- rolled from NOW.md: the 2026-12-21 daily reader bullet: it used the existing weekly external key RPC, requested only a count, and its first scheduled run published 0 on 2026-12-21; the metric stays unchanged on a missing or invalid response. The comparison against the dashboard stays open under "What is next".
- rolled from NOW.md: 2026-12-20, the quickstart links signed-in developers directly to key creation and offers magic-link sign-in for new builders; the shared example guards against an unset key and explains a below-threshold result.
- rolled from NOW.md: 2026-12-15 (#102), every answer and /why page has a Markdown copy at its URL plus `.md` (and `/answers.md`, `/why.md`), served as text/markdown with a canonical Link header, listed in llms.txt and llms-full.txt, kept out of the sitemap, with a test that fails if a copy carries a word its page does not show. `src/server.ts` reports AI crawler visits (host, path, bot slug only) to Control Center and does nothing until AEO_CRAWLER_TOKEN is set. The 2026-12-15 entry in "What changed recently" keeps the summary.

## 2026-12-21

- documentation sweep at `e8cbdf3`: README, AGENTS.md, `docs/OUTSTANDING.md`, `docs-internal/`, the GTM banners and NOW.md reconciled with the code, the live site and GitHub. The North Star outcome now leads the README and AGENTS.md.
- replaced in NOW.md: "Next (2026-12-20): Check the first scheduled result against the dashboard weekly count." The scheduled run published 0 on 2026-12-21; the comparison itself stays open in NOW.md as its own item.
- rolled from NOW.md: **2026-11-20: Firecrawl (page reading) and Parallel (web search) keys exist for this project, unused.** They were added to the edge function secrets of the Supabase project this repository runs on; checked by name only, no value read, no spend yet. They are readable from that project's edge functions only, not from GitHub Actions, Vercel or Python unless mirrored (a secret write that needs Krish's approval). The extraction lives in the separate worker, so any page-reading fallback belongs there: compare it against the worker's own extractor on a sample first, and keep the 100 percent coverage rule for anything added under `src/lib/api` (`5cf64af`; closeout note `now-notes/2026-11-20-firecrawl-parallel-keys.md`).

## 2026-12-19

- reconciled at `3b90a40`: NOW.md re-stamped; "Where it is right now" cut from 10 bullets to 8 (audit `where_too_many`) by merging neighbours, and the #102 bullet no longer calls its work an unmerged branch.
- rolled from NOW.md: **2026-11-15: Fincept Terminal evaluated, none of it integrated, one real defect fixed.** Fincept (AGPL-3.0-or-later, C++/Qt desktop with Python connectors) was assessed for Legibility and none of it was integrated: it is market and macro data, outside product data for agents, and copying its code into this network service would put the app under AGPL. The evaluation found one real defect in compare_products, fixed and live: price_delta no longer computes a spread across currencies (USD 110 against GBP 66 used to return a spread of 44 "USD"); it returns null with price_delta_reason "mixed_currencies", and same-currency output is unchanged (`f47e333`, PR 67; production deploy READY by Vercel API readback, 15 Nov). Cross-currency conversion is deliberately not built; if Krish wants it, it reads ECB reference rates directly, never Fincept code.

## 2026-12-14

- re-stamped at `d2acb94`: no non-steward commit since; NOW.md as_of moved only. The audit finding on the North Star check (dated 2026-11-20) is left: the steward may not write `holds`, so a session that re-reads the North Star must re-date it.

## 2026-12-13

- reconciled at `d2acb94`: one commit since `aab068d` synced the canon block in AGENTS.md only; no documentation consequence, so NOW.md was re-stamped (head and as_of). The North Star check line (2026-11-20) stays as written: only a session that re-read the North Star can re-date it.

## 2026-12-12

- reconciled at `aab068d`: three commits since `68a034a` (canon sync, closeout fold, branch sweep) touched no product code; NOW.md re-stamped with a bullet for the sweep. Audit fixes: "Where it is right now" cut to 8 bullets, an open-ended "Next" line rewritten without a stale date.
- rolled from NOW.md: the 2026-11-20 fragment bullet "Nothing in this repository; the extraction lives in the separate worker..." and the duplicate Firecrawl/Parallel bullet under "Where it is right now"; both are covered by the 2026-11-20 entry in "What changed recently".
- the North Star check (2026-11-20) is left for the next session to re-date; the steward does not write `holds`.

## 2026-12-06

- stamped at `ec09b87`: no non-steward commits since; NOW.md as_of re-stamped. The closeout note `now-notes/2026-11-20-firecrawl-parallel-keys.md` is still malformed for the fold (its content is already in NOW.md), so it stays for a person; the North Star check dated 2026-11-15 is left for the next session to re-date.

## 2026-11-30

- reconciled at `ec09b87`: the six commits since `91484a5` were canon block syncs and one docs note (`5cf64af`, Firecrawl and Parallel keys). The closeout fold could not place `now-notes/2026-11-20-firecrawl-parallel-keys.md` (headings and prose lines, no `Status:`/`Changed:`/`Next:`), so its content was written into NOW.md by hand and the note was left in place for a person. Rolled the bullets older than 30 days; NOW.md head and as_of re-stamped.
- rolled from NOW.md: **2026-10-28: a design system and a brand book, extracted from the code.** Every hard-coded copy of a brand colour had drifted to an approximation (navy #0E1B2C for a token that renders #071725). The favicon set, app icons, social cards, manifest and theme-color meta now use the token renders, regenerated by `scripts/build-brand-assets.ts`, and `src/test/brand-colours.test.ts` fails if a token moves without them. The four branded auth emails moved to the token colours and live in `supabase/templates/`; Krish approved applying them on 28 Oct, and a readback of the auth config matched each file byte for byte (`docs-internal/ops.md`, "Change the auth emails"). Four of the brand's own pairs miss 4.5:1 for small text; they are kept exact and flagged in the design system.
- rolled from NOW.md: **2026-10-27: the growth engine's app contract, A1 to A8 (growth-legibility `docs/handoff/APP-PHASE-1.md`), built in seven pull requests.** Where each stands: - **A1, the internal list and `northstar_weekly_keys`: live** (PR 45, migration `20261027120000` applied). Krish's account is on the list; the number is measured per ISO week and external key (0 this week). - **A2, attribution capture: live** (PR 46, `20261027130000` applied). Landing touch in a 30-day first-party cookie, enrolment and key touches, first client, GA4 and PostHog `generate_lead` and `sign_up`. `test_run` follows from A3. Waiting on Krish: mark those three as key events in GA admin. - **A4, the row-level export: live** (PR 47, `20261027140000` applied). `GET /api/internal/growth/export`; the token is held only as its hash and the ids are keyed, and both are set. The token is today the growth engine's Control Center bearer, so rotating that bearer breaks the export until a dedicated token replaces it (`docs-internal/ops.md`). Events coverage stays false until bounces, complaints, unsubscribes and referrals are recorded; no `trial_granted` or `trial_ended` event is emitted. - **A6 and A7, role contact, tool metadata and `server.json`: live** (PR 48, no migration). Waiting on Krish: create his registry publishing key, publish `server.json` and submit the directory listings by 5 November (steps in `docs-internal/ops.md`). - **A3, the run-first Founding 200 page: merged** (PR 49, `20261027150000` applied), **paused** until Krish creates the Turnstile keys (steps in `docs-internal/ops.md`). His approval of its words and limits is recorded in that PR. `public/llms.txt` leaves the page out until it opens. - **A5, x402 calls logged: live** (PR 50, `20261027160000` applied). Settlements are vouched for from capture start; move `capture_sources` earlier only with on-chain evidence. - **A8, the 30-day trial: live** (PR 51, `20261027170000` applied). Shipped with the proposed defaults (5,000 reads, the clock from the grant, Free from day 30, automatic Founding 200 trials off) under the go-ahead for every app deploy in the A1 to A8 brief. A paid plan wins, a live grant serves up to its allowance and its own measured fuse, otherwise Free decides, so a trial is never worse than Free; the 402 says the trial is used up and nothing was charged. Grants are Krish's click on `/dashboard/waitlist`, Trials. Nothing touches Stripe.
- rolled from NOW.md: **2026-10-27: an independent audit of the docs, and every finding fixed.** Runbooks now point migrations at the project named in `supabase/config.toml`, never by id; the operator runbooks for the export token, the Founding 200 page, the MCP Registry, the internal list, trials and the number are in `docs-internal/ops.md`; Stripe ids, a personal address and the old project id are gone from the docs. Two small code changes came with it: the Founding 200 offer now follows the automatic-trial flag, so turning it on cannot leave the page promising Free's 1,000 reads, and `/docs/mcp` shows the real tool list, key auth and a manifest link and no longer claims a mainnet date. `/terms` now states the trial and that x402 is on testnet; `/privacy` states how long the new records are kept.
- rolled from NOW.md: 2026-10-23 **The North Star now has a number, a weekly ladder and an urgency rating, so every session knows how far behind it is and how hard to push.** Ruling (Krish, 2026-10-23): every repository chases one aggressive number on a weekly ladder, and urgency U1 to U5 sets its intensity. The number and ladder are in `docs/NORTH_STAR.md`; where it stands is the first line under "Where it is right now". Contract: ai-harness `contract/north-star-metric.md`.
- rolled from NOW.md: **2026-10-19: Mindmaker LLC and Mindmaker Ltd named in the footer, terms and privacy** (`a7709ac`; ruling in the commit).
- rolled from NOW.md: **2026-10-18: the North Star was set** (`abd91f7`, `f3c6b77`): by March 2027, more revenue from agents paying per call in USDC on mainnet than from human sign-ups, with a hundred production agents depending on it every week.

## 2026-11-17

- reconciled at `91484a5`: six commits since `84913e8` (the compare_products currency fix, a test window fix, two canon syncs, the closeout fold) were already closed out in NOW.md. Fixed the audit finding `where_too_many`: the Fincept evaluation moved from "Where it is right now" to "What changed recently" (it is history, not state). NOW.md head and as_of re-stamped. The North Star check (2026-11-15) is carried forward unchanged.

## 2026-11-11

- stamped at `84913e8`: no product commits since; NOW.md as_of re-stamped. The North Star check (2026-10-28) is 14 days old; left for a session to re-date, since the steward never writes `holds`.

## 2026-11-07

- stamped at `84913e8`: no product commits since; NOW.md as_of re-stamped. The North Star check (2026-10-28) is still 10 days old; only a session that re-reads the North Star can re-date it, so it is left as written.

## 2026-11-05

- stamped at `84913e8`: no commits since the 2026-11-03 stamp except steward re-stamps; NOW.md as_of re-stamped. The audit's North Star check age finding (check dated 2026-10-28) is left for a session to re-date, since the steward never writes `holds`.

## 2026-11-03

- stamped at `84913e8`: the only commit since `8a41e0b` was a canon block sync with no documentation consequence; NOW.md head and as_of re-stamped, nothing else changed.

## 2026-10-30

- reconciled at `30c27f3`: the seven commits since `44cf0b2` were brand colours, the auth email templates and canon or harness syncs; NOW.md already carried the brand and auth-email work, so it was shortened to meet the audit (one bullet over the line limit, eleven "right now" bullets, no "Next" line) and re-stamped.
- rolled from NOW.md: **2026-10-23: magic-link sign-in works again.** The Supabase auth sender now sits on the Resend-verified domain; a sign-in request for an existing account returned 200 and the account's send time was stamped (auth config and user readback). No code changed.
- rolled from NOW.md: **2026-10-21: a readable error when the magic-link email fails** (`e62a623`). supabase-js turned a failed send into a bare "{}" toast; the cause sat in the Supabase SMTP sender.
- rolled from NOW.md: **2026-10-21: the public errors and rate-limits docs now match the API** (`346c1c3`). They promised per-day and concurrency caps, a `code` field and a 451 takedown that the API never had; both pages now render from one source checked against the routes, the plans seed and the MCP server.
- rolled from NOW.md: **2026-10-21: the answer hub and agent-first discovery** (`c9c2a54`), so an agent can find how to reach the MCP server and pay per call from search, assistants, `llms.txt`, the feed and `/.well-known/mcp.json`. The old social card still showed the dead "plinth" wordmark.
- rolled from NOW.md: **2026-10-03: TanStack Start bumped to clear an XSS advisory** that had made Vercel block every deploy (`95126cc`), and the public contact moved off the old brand's domain (`55a9ab0`).
- rolled from NOW.md: the long form of the 2026-10-28 brand bullet (design system artifact and brand book PDF, Drive copies replaced and checked by md5, the email logo on the same cream, the italic line on the social cards now `stone`).

## 2026-10-28

- reconciled at `44cf0b2`: the nine commits since `48aca05` (A1 to A8, the docs audit and its re-check) were already closed out in NOW.md by their sessions and checked against the digest; NOW.md was re-stamped (head and as_of) and nothing else changed.
- rolled from NOW.md: **2026-09-27: a Google Analytics tag on every page, beside PostHog** (`1403690`).

## 2026-10-27

- rolled from NOW.md: **2026-09-23: Legibility moved to a new database after its old one was given to another product** (`272023a`). The 18 Sep cleanup dropped its schema, users and cron and wiped the migration ledger; all 18 migrations were applied again and the calibration record was restored as a marked reconstruction, never a re-run. The same day: the cohort sweep finally writes what it reads (it had contained zero inserts, `bb892ba`), the index was published and its arithmetic tested (`10bf892`), the rename to Legibility finished on the app side (the worker had been rejecting every cache write for seven weeks, `4752215`), and a Stripe webhook still pointing at the deleted pre-revival deployment was removed (`b94fd93`).

## 2026-10-23

- reconciled at `0fac675`: three commits since `7e1f8b8` touched only harness files, workflows and `.prettierignore`; no documentation consequence, so NOW.md was re-stamped and nothing else.

## 2026-10-22

- reconciled at `7e1f8b8`: first NOW.md, written by hand at enrolment in the docs steward fleet.
