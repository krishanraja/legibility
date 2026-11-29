# History log

Newest first. Entries are written by the docs steward (see the steward link in
NOW.md) and by humans doing the same job by hand. Nothing in this file
describes current behaviour; NOW.md and the state doc do.

## 2026-11-29

- reconciled at `ec09b87`: six commits since `91484a5` were canon syncs plus a docs note on the new Firecrawl and Parallel keys (`5cf64af`). NOW.md gained that note as a bullet and was re-stamped. The closeout note `now-notes/2026-11-20-firecrawl-parallel-keys.md` could not be folded (free-form lines) and was rewritten in the fold's format, so the next fold can place it.
- rolled from NOW.md: **2026-10-28: a design system and a brand book, extracted from the code.** Hard-coded copies of brand colours had drifted (navy #0E1B2C for a token that renders #071725); favicons, app icons, social cards, manifest and theme-color now use the token renders from `scripts/build-brand-assets.ts`, and `src/test/brand-colours.test.ts` fails if a token moves without them. The four branded auth emails in `supabase/templates/` were applied on Krish's approval, 28 Oct, and a readback matched byte for byte. Four brand pairs miss 4.5:1 for small text; kept exact and flagged.
- rolled from NOW.md: **2026-10-27: the growth engine's app contract, A1 to A8, built in seven pull requests.** A1 internal list and `northstar_weekly_keys` live (PR 45); A2 attribution capture live (PR 46), GA key events still to be marked by Krish; A4 row-level export live (PR 47), its token is today the growth engine's Control Center bearer; A6 and A7 role contact, tool metadata and `server.json` live (PR 48); A3 Founding 200 page merged and paused until Turnstile keys exist (PR 49); A5 x402 calls logged live (PR 50), settlements vouched from capture start; A8 30-day trial live (PR 51) with proposed defaults (5,000 reads, clock from grant, Free from day 30, automatic Founding 200 trials off). Open actions stay in NOW.md "What is next".
- rolled from NOW.md: **2026-10-27: an independent audit of the docs, and every finding fixed.** Runbooks point migrations at the project in `supabase/config.toml`; operator runbooks moved into `docs-internal/ops.md`; Stripe ids, a personal address and the old project id left the docs; the Founding 200 offer now follows the automatic-trial flag; `/docs/mcp` shows the real tool list; `/terms` states the trial and x402 on testnet; `/privacy` states retention of the new records.
- rolled from NOW.md: **2026-10-23: the North Star got a number, a weekly ladder and an urgency rating.** Ruling (Krish, 2026-10-23): every repository chases one aggressive number on a weekly ladder, urgency U1 to U5 sets intensity (`docs/NORTH_STAR.md`; ai-harness `contract/north-star-metric.md`).
- rolled from NOW.md: **2026-10-19: Mindmaker LLC and Mindmaker Ltd named in the footer, terms and privacy** (`a7709ac`).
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
