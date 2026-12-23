# Design

## Direction: Editorial Warm

Print-press warmth, typographic confidence, no SaaS gloss. Generous
whitespace, rules and hairlines instead of cards-with-shadows. Mono used as
accent, not as the dominant voice.

## Colour tokens

Defined as `oklch` in `src/styles.css`. Use the token, never a hex.

| Token                | Role                                 |
| -------------------- | ------------------------------------ |
| `--background`       | Cream page background                |
| `--surface`          | Slightly raised panel                |
| `--foreground`       | Deep navy text                       |
| `--muted-foreground` | Secondary text                       |
| `--signal`           | Terracotta accent (CTAs, highlights) |
| `--verified`         | Cool green (rare; payment states)    |
| `--hairline`         | Border colour                        |
| `--stone`            | Italic editorial text                |

Never hardcode `text-white`, `bg-black`, or bracket hex utilities.

## Typography

- **Display:** Instrument Serif (regular + italic). Use for H1/H2 and any
  feature number.
- **Body:** Inter 400/500/600/700.
- **Mono:** JetBrains Mono for code, labels, section markers (`§02`), and
  small uppercase chrome.

Apply `text-balance` to every H1 and H2. Multi-line marketing text should
breathe; never use hardcoded `<br/>`.

## Logo

The two original PNG assets remain the masters. The components import the
smaller `legibility-wordmark-site.png` and `legibility-icon-site.png` renditions
from the same folder. Preserve the alpha channel and original colours.

- `src/assets/legibility-wordmark-new.png.png`: the wordmark (header + footer).
  This is the only wordmark. The earlier `legibility-wordmark.png` is deleted;
  do not reintroduce it. The doubled extension is the name as supplied and is
  kept deliberately so the file stays byte-identical to what was uploaded.
- `src/assets/legibility-icon-and-favicon.png`: the square mark (header lockup).

Favicon and apple-touch icon are served from `public/` (`/favicon.png`,
`/apple-touch-icon.png`) and wired in `src/routes/__root.tsx`.

Size the two assets by their ink, not by their canvas. The icon is a solid
tile: ink fills 97.5% of the box, aspect 1.00. The wordmark is a tight crop:
ink fills 78.0% of the box, aspect 4.16 (canvas 1715x496). Because the two
fill their boxes so differently, equal `h-` classes do not produce a balanced
lockup.

The public header scales the icon up to 56px tall and the wordmark to 40px (ink ~31px tall,
box ~138px wide), giving the 55% cap-height-to-mark ratio a horizontal lockup
wants. The muted “machine readability” tagline appears when the header is
at least 74rem wide. The footer and dashboard use the wordmark alone. Never recolour the logo
in CSS; the wordmark carries its own dark-to-gold gradient, so a CSS tint would
flatten it. If a new tint is needed, upload a new asset.

The wordmark's left glyphs are near-black. It is legible on the cream
`--background` the site actually ships. The `.dark` token block in
`src/styles.css` is defined but never applied (nothing adds the class), so this
is not a live problem; it would become one if dark mode is ever switched on. Every route's `head()` uses `pageMeta()` (`src/lib/seo.ts`), which sets og:image to
`public/og.png` (1200x630) unless the route passes its own; the answer hub uses
`public/og-answers.png`.

## Shipped surfaces

### The homepage check

The homepage is for a catalogue owner. Its form accepts a public domain before
sign-in. Keep the label visible after typing and the cost and sign-in terms
near the field. The page checks the HTML before scripts run. A finding concerns
the homepage only. It cannot establish that a product is in stock, that a price
is correct or that an assistant will cite the shop. Use the server's reason
and observation time in the result, saved history and email.

The display headline uses Instrument Serif, with the second line in italic
stone. Use the compact version in a short landscape viewport. Keep the input,
action and reading together on a narrow screen. The weekly index is separate
and uses its own dated records. A failed or stale run needs a visible status.

### Mobile front door

`src/components/site/SiteHeader.tsx` has a working mobile nav: a hamburger
toggles the same docs / pricing / mcp / sign-in links that show on desktop,
so sign-in is reachable on a phone. Do not ship a header that drops these on
mobile.

### Dashboard

`/dashboard` (`dashboard.tsx`) is a navigation shell over seven routes: Overview,
API keys, Usage, Billing, Webhooks, Metrics and Waitlist. Metrics and Waitlist
are labelled as admin tabs. Other members see an "admins only" message on each page. Waitlist holds two views, the waitlist itself and Trials (A8),
where an admin grants or ends a 30-day trial. The current route has a visible underline and a tinted
background. Navigation wraps above the content under 64rem. Keep the sign-out
button visible even with a long address. Check the example calls in the
dashboard and docs with a disposable key before shipping. Never point a sample at a domain
that does not resolve.

### Metrics (admin only)

`/dashboard/metrics` is the North Star surface, gated to Legibility admins. It
leads with the North Star number for this ISO week (external keys with a trusted
read, from `northstar_weekly_keys`, or "not measured" when the read fails), then
trusted-reads-per-account, the moat metric (golden precision at gate,
with its Wilson lower bound and calibration version), gate-pass rate by
method (labelled clearly as gate-pass, NOT correctness), the internal list
(the accounts and keys left out of the number, kept by an admin), and the kill
dashboard. It reads near zero until real accounts make repeat trusted calls,
and the page says so. Keep that honesty: do not dress a zero up as traction.

### The Founding 200 page

`/founding-200` (`src/routes/founding-200.tsx`, views in
`src/components/founding/FoundingViews.tsx`) is run-first: one product URL or
barcode, the result inline with no account, and only then an email for a
sign-in link; after it, the key once, the report, and a curl and an MCP config
with the builder's own input. The words live in `src/lib/api/founding.ts`
(`COPY`, `REFUSALS`); the offer follows `FOUNDING_AUTO_TRIAL` (`offerText`).
`FORBIDDEN_COPY` keeps every state free of a booking link, an em dash, a
mainnet claim, "unlimited", a waived charge or a dollar price, and the tests
render every state against it. A call is offered only to an entrant whose
product was read with confidence, by email to the role address. Without the
Turnstile keys the page says the test is paused.

### The MCP docs page

`/docs/mcp` (`src/components/docs/McpDocs.tsx`) renders the tool list the
server serves (`TOOLS`), the key auth and a link to `/.well-known/mcp.json`.
It says x402 is on testnet and claims no mainnet date.

## Voice

- Plain, editorial, declarative. Short sentences. Prefer a period over an em
  dash.
- Never use the em dash. Use a period, a comma, parentheses, or a middle dot
  (·). This rule is mechanical: CI greps for the character across `src/`,
  `docs/`, `docs-internal/`, `public/` and the README, and fails the build on a
  hit. (The character is not written out here, so that this file passes its own
  rule.)
- Title separator is the middle dot (·), for example "Legibility · Product data
  for agents".
- Honest before clever. "Price is a band" beats "real-time pricing". Every
  sample and every hero value must be reproducible against the live API.

### On-brand vs off-brand

| Off-brand                                     | On-brand                                               |
| --------------------------------------------- | ------------------------------------------------------ |
| "AI-powered next-gen product intelligence."   | "Typed product object, confidence per field."          |
| "Real-time pricing across the entire web."    | "Price as a band, with as_of and n_sources."           |
| "Unleash your agents with our seamless API!"  | "Agents can discover the MCP server and pay per call." |
| "Trusted by leading enterprises."             | (omit; use a real customer logo or nothing)            |
| A hero object richer than the engine returns. | The exact captured call, private-beta caveat and all.  |

---

Last reviewed: 2026-10-27.
