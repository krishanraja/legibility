# Contributing

This is an internal contributor guide for humans and AI agents working on
Legibility.

Legibility is two repos. This one is the app (public site, dashboard, REST +
MCP surface, billing, metering). The extraction engine, the confidence
scorer, the is-product verifier, calibration, and the eval harness live in a
separate repo, `legibility-worker`. The app validates the returned evidence
and decides whether it can bill for and deliver an answer. Test the worker
and the full route separately.

## Branching

Real git. Never push to `main` directly: branch, open a PR, get green CI,
squash-merge, then sync. Vercel auto-deploys `main` and builds a preview for
every PR. End commit messages with the `Co-Authored-By` trailer.

## Commit style

- Imperative subject, 60 chars or fewer: "Add the errors docs page".
- Body: what and why, not how.
- One concern per commit when possible.

## Plan vs build mode

- **Plan mode** for anything with multiple files, schema changes, or
  cross-role impact (for example brand + docs + copy).
- **Build mode** for narrow, well-scoped edits.

## Where to put things

| Adding...                            | Goes in                                                                                                                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A public page                        | `src/routes/<name>.tsx`                                                                                                                                                      |
| A docs page                          | `src/routes/docs.<name>.tsx` + sidebar link                                                                                                                                  |
| A dashboard page                     | `src/routes/_authenticated/dashboard.<name>.tsx`                                                                                                                             |
| A REST endpoint                      | `src/routes/api/v1/<name>.ts`                                                                                                                                                |
| An inbound provider webhook receiver | `src/routes/api/<provider>/<name>.ts` (for example `api/stripe/webhook.ts`). Legibility receives provider webhooks; it does NOT send outbound webhooks to customers.         |
| A client-callable server function    | `src/lib/api/<area>.functions.ts`                                                                                                                                            |
| A server-only helper                 | `src/lib/api/<area>.server.ts` or `src/integrations/...server.ts`                                                                                                            |
| A migration                          | Write the SQL in `supabase/migrations/`, test it in PGlite (`src/test/db/`), apply it to the project named in `supabase/config.toml`, and only then merge code that reads it |
| An image / font / binary asset       | `src/assets/` or `public/`                                                                                                                                                   |
| Engine, scorer, calibration, eval    | the `legibility-worker` repo, not here                                                                                                                                       |

## The eval harness (the engine's ground truth)

The engine's correctness is measured against a labelled golden set in the
`legibility-worker` repo. The paths below are in that repo. Its CI runs the
typecheck and the unit tests on every change. It does not run this evaluation,
which reads live pages, so a person runs it by hand.

- `test/golden-set.json` is the labelled truth set (316 rows). Each
  row is a reference (URL / GTIN / name), the expected object, and an
  `is_product` boolean (a real product versus a 404, a block page, a
  homepage redirect, or an adversarial non-product).
- `test/eval.ts` runs every row through the engine and reports the
  numbers that matter: precision at the 0.7 gate (with a Wilson lower
  bound), adversarial rejection rate, GTIN recall, and crash count. The gate
  is only allowed to move when this harness says it should.
- Held-out test-split baseline to protect: precision at gate 1.0 (Wilson low
  0.832), adversarial rejection 1.0, GTIN recall 1.0, zero crashes. A change
  that drops any of these is not shippable. Live pages change and labels go
  out of date, so run before and after on the same day and compare the two.

Run the harness before and after any change to the scorer (`confidence.ts`),
the is-product verifier (`isproduct.ts`), the extractor (`extract.ts`), or
name resolve (`resolve.ts`). A scorer change with no eval run is not
reviewable.

## Calibration

The code is in the worker repo too.

`confidence` is a fitted score. The 0.7 trusted-read threshold is a billing
rule. Test calibration on independent, current examples before estimating
correctness for a field, category or customer. The 63-case run from 6 July 2026
accepted only 19 of 51 labelled products. Its match rule can accept missing
prices. Report refusals, label disputes and coverage alongside precision.
See [the public claims check](./legibility-operations.md#check-a-public-claim).

- `test/fit-calibration.ts` fits the isotonic mapping from raw scores to
  calibrated probabilities against the golden set.
- `src/calibrate.ts` applies that mapping at request time.
- `src/calibration.json` is the fitted mapping, committed and versioned.
- Check `calibration_version` on a delivered observation. A failed attempt
  can lack a version. When you refit, bump it so older and newer observations
  stay distinguishable. Never edit
  `calibration.json` by hand: refit it.

## CI

`.github/workflows/ci.yml` runs on every PR and on push to `main`:

1. **gitleaks** secret scan. Fails the build on any committed secret. Hard
   gate: a leaked key blocks the merge.
2. **No em dashes.** CI greps for the character across `src/`, `docs/`,
   `docs-internal/`, `public/` and the README, restricted to text files, and
   fails on any hit. House style, mechanically enforced. Use a period, comma,
   colon, or "to" for ranges.
3. **Format:** `bun run format:check`. Hard gate. Run `bun run format` to fix.
4. **Typecheck:** `bunx tsc --noEmit`. Hard gate.
5. **Lint:** `bun run lint`. Hard gate. The `continue-on-error` escape hatch was
   removed once the repo-wide prettier pass landed. Do not reintroduce it.
6. **Quality manual and published accuracy.** `node scripts/check-quality-manual.mjs`
   fails when [the manual](../docs/QUALITY_MANUAL.md) names a file, command or
   blocking check that is not there. `node --test scripts/published-accuracy.test.mjs`
   fails when the README, `public/llms.txt` or the calibrated-confidence answer
   no longer states the figures in `src/data/calibration.json`. Both run before
   the format check.
7. **Published facts and unit tests.** Run `bun test scripts/published-facts.test.ts`.
   CI also runs `bun test scripts/sweep-offline.test.ts` and
   `node --test scripts/production-readers.test.mjs` before a build. Repeat the
   [offline rehearsal](./legibility-operations.md#offline-rehearsal-and-rollback)
   without live credentials. Run `npx vitest run --coverage`. Every
   file in `src/lib/api/` except `*.functions.ts`, and `api-keys.server.ts`, is
   held at 100 percent line and branch. Those thresholds are a protected path:
   lowering one to make a run go green is a guardrail trip, not a fix. The same run includes the migration
   tests in `src/test/db/`: every file in `supabase/migrations/` applied in order
   to an in-process Postgres (PGlite) with Supabase's roles, default grants,
   `auth.users` and the `pg_cron` calls stubbed, so a migration's triggers,
   grants and week arithmetic are tested as SQL with no network or secrets.
8. **Build:** `bun run build`. Hard gate. It also rewrites `public/sitemap.xml`;
   revert that file if the only change is a date.
9. **Database checks:** `bun scripts/sync-calibration.ts --check` and
   `bun scripts/sync-plans.ts --check`. Hard gates that compare the published
   calibration figures and plan figures with the live tables. They run only
   when the `SUPABASE_SERVICE_ROLE_KEY` secret is present (skipped on forks).
10. **llms-full.txt:** `bun scripts/build-llms-full.ts --check`. Hard gate: the
    long form is generated from `public/llms.txt` and the failure-reason
    content. After editing `llms.txt`, regenerate with
    `bun scripts/build-llms-full.ts`.
11. **GEO artifacts:** `bun scripts/check-geo.ts`. Hard gate. Validates robots.txt
    group semantics, the sitemap, and that public plan claims match the JSON-LD
    offers.

A pull request also runs two checks owned by `ai-harness`: `font-rule`, which
refuses a newly added banned font, and `closeout`
(`.github/workflows/harness-repository-context.yml`).

Get CI green before asking for review.

## Before you ship (checklist)

- [ ] The entry for the part you changed in [the quality manual](../docs/QUALITY_MANUAL.md)
      still says what is true.
- [ ] No em dashes in copy (the CI house-style step passes).
- [ ] Every new public table has GRANTs and RLS policies in the migration.
- [ ] Every authed server function chains `requireSupabaseAuth`.
- [ ] Every new route has its own `head()` with title, description, og:title, og:description.
- [ ] Public route loaders do NOT call protected server functions.
- [ ] Logo and favicon still render (smoke check at `/` and the browser tab icon).
- [ ] Engine change? The eval harness (`test/eval.ts` in the worker repo) was re-run and
      precision, adversarial rejection, GTIN recall, and crash count did not
      regress.
- [ ] Refit calibration? `calibration_version` was bumped and
      `calibration.json` regenerated (not hand-edited).
- [ ] Any new wedge / table / surface is reflected in the matching
      `docs-internal/*.md`.
- [ ] `docs-internal/README.md` updated if a load-bearing rule changed.

## Asking the user

Use the questions tool when scope or preference is genuinely ambiguous. Do
not ask about settled defaults (Vercel hosting, the Supabase project named in
`supabase/config.toml`, the standalone `legibility-worker` extraction worker).

---

Last reviewed: 2026-10-27.
