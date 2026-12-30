# Security

## Auth model

- Email auth via Supabase Auth (the project named in `supabase/config.toml`).
- Sessions managed by Supabase; never persisted server-side.
- A customer key starts with `lgk_` followed by 24 random bytes encoded as
  32 base64url characters. Show the secret once. Only identifying fragments
  and a SHA-256 hash are retained. One key may be active per account.
  Revoking it interrupts current clients. See [replacement](./support.md#i-lost-my-api-key).
- The product tools under `/api/v1/` require a bearer key. The page check
  (`dispute_check`), the evidence read (`evidence/{id}`) and `can_buy` are free and
  need none, and are limited by IP address. An invalid key receives a 401 when the lookup completes. A lookup outage gets a 503. Check the deployment
  first if a caller reports a reader configuration error.

## Worker auth (fail closed)

- The extraction worker (`legibility-worker`) shares `LEGIBILITY_EXTRACTOR_TOKEN`
  with the app (the worker's own variable name lives in its repository). It refuses to serve without it: on boot, an unset token
  calls `process.exit(1)` (see `src/server.ts` in the worker repo). Local dev must opt
  in explicitly with `LEGIBILITY_ALLOW_INSECURE_DEV=1`, never silently.
- `/extract` checks the bearer with a length-guarded constant-time compare
  (`timingSafeEqual`); a bad or absent token returns 401.
- The app fails closed too: if `LEGIBILITY_EXTRACTOR_URL` / `LEGIBILITY_EXTRACTOR_TOKEN`
  are unset, `read_product` returns a clean 503 (`external_worker_not_configured`)
  rather than calling out unauthenticated.

## Roles

Two roles: `user`, `admin`. Stored in `user_roles` only. Checked via
`public.has_role(_user_id, _role)` security-definer function. NEVER
store role on `profiles`.

## RLS posture

Use the [table inventory](./data-model.md#tables) together with effective
grants and RLS policies in the target database. A grant alone does not prove
access. Check the actual caller and the defaults on a fresh database and
after an upgrade.

- Customers can read their own usage, key metadata and subscriptions.
  The outcome policy allows an owner to submit a report. A trigger also
  requires a corresponding trusted read on the account. A service role
  submitting on an owner's behalf must meet the same evidence check.
- Membership in `user_roles` controls administration. Keep raw product
  cache rows, reservations, account classifications, unconfirmed payments
  and the details of saved checks off public client queries.
- Service-only helpers and their grants are listed with the corresponding
  migrations. Verify each overload, including after a rollout. The app's
  meter capability header indicates protocol support. It grants no access.
- The private cache schema keeps identity and source bindings behind
  narrow functions and triggers. Do not expose raw URLs, cache contents or
  customer evidence in a health check.

## The growth export and the Founding 200 page

- `GET /api/internal/growth/export` takes one bearer token, held only as its
  SHA-256 (`GROWTH_EXPORT_TOKEN_SHA256`) and compared in constant time; 401
  with no detail otherwise, and to everyone when the hash is unset. Its ids
  are HMACs under `EXPORT_ID_KEY` (503 when unset). It never carries an email,
  a name, an IP, a product input, a key, a wallet address or a database id.
  Rotation: `docs-internal/ops.md`, "Growth export token".
- The Founding 200 page checks Cloudflare Turnstile server-side on every run
  and fails closed: no secret, a network error or a bad token refuses the run.
  The IP is never stored; the daily limits key on an HMAC of it under
  `EXPORT_ID_KEY`, so rotating that key resets the limits.

## Secrets handling

- Secrets are Vercel environment variables (app and worker projects), stored
  sensitive. Ops copies live in the local gitignored vault
  (`.claude/secrets/legibility.env`); never inline a secret into a commit, PR, or
  synced doc.
- Read inside server-function handlers (or dynamically imported `*.server.ts`),
  never at module scope of client-imported files.
- The Supabase service-role key is never imported at the top level of a route file.
- Full rotation procedure and the standing rule ("any credential ever seen in a
  transcript, commit, or synced doc is EXPOSED and gets rotated") live in
  `docs/security-rotation.md`.

### Exposed keys pending rotation (founder action)

These were pasted in chat during the build and are still live. They are on the
rotation queue in `docs/security-rotation.md` and are the founder's to delete:

- The chat-pasted `sk_live` Stripe secret key(s): delete in the Stripe dashboard,
  replace with a fresh restricted key.
- The service-role key of the old Supabase project (now CTRL's): reset it.
  Nothing in Legibility uses that project any more.

Rotate the worker token by setting the new value on the worker first, deploying,
then the app, so the fail-closed sequence never opens a gap.

## Secret scanning (CI)

- `.github/workflows/ci.yml` runs a `secret-scan` job (gitleaks) on every PR and
  every push to `main`; a committed secret fails the build.
- Test the scanner with a fake `sk_live_000...` on a throwaway branch, never a
  real secret.

## Abuse handling

- Keyed product reads use a per-account request budget over 60 seconds,
  plan allowance and an atomic reservation. At the rate limit a 429 supplies
  `Retry-After`. The outcome-reporting endpoint verifies ownership separately.
  Payment verification uses a separate per-instance request limit.
- An unpaid account can reach a hard stop on trusted reads or estimated
  processing cost. A null or sub-threshold product uses no trusted allowance.
  Failed calls can still cost the service money. A missing estimate needs
  [reconciliation](./legibility-operations.md#reconcile-the-numbers).
- A removal can cover the selected page or its confirmed destination.
  Preserve the flagged identity across purge. Test the current URL, earlier
  alias and any saved observation. Follow the [removal guide](./legal-trust.md).
- `/api/check` checks every redirect and where the name resolves before it
  connects (`src/lib/api/public-fetch.ts`).
- No bulk endpoints, no result pagination in v1.
- IP-level throttling of repeated unauthenticated 401s is not implemented yet
  (roadmap); today the fail-closed 401s on the app and worker are the floor.

## Dependency policy

- The app runs on Vercel Node functions, so full Node is available. Still keep
  functions lean and prefer fetch over heavy SDKs (the Stripe and x402
  integrations use plain `fetch`, not SDKs).
- `bun audit` before each release; high/critical patched the same week.
- Keep cold starts small: avoid pulling large native deps into the SSR path.

## Security memory

Live posture and ignored-finding rationale: see the project security
memory (managed via the security tool). Update both when posture
changes.

---

Last reviewed: 2026-10-27.
