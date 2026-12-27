# Design

## Direction: black, white and gold

Krish approved this look from rendered pictures on 25 December 2026 ("The rest you can upgrade").
It replaces the cream, navy and serif look called Editorial Warm.

A page is a stack of full-width bands in white, ink or gold. Headlines are heavy and wide.
Corners are square. Structure is drawn with 3px ink rules, and nothing sits in a rounded card or
a pill. The site's own address runs across the top of the homepage as a real barcode.

Do not use any of these: small spaced-out capital labels above a heading, a headline with half
of it in italic or a second colour, a coloured strip down the left of a callout, gradients,
glass or shadows.

## Colour tokens

Defined as `oklch` in `src/styles.css`. Use the token, never a hex. Hard-coded copies exist only
where a CSS variable cannot reach (icons, cards, emails, the manifest, the static error page, the
barcode's bars), and `src/test/brand-colours.test.ts` holds those to the tokens.

| Token                | Render    | Role                                                           |
| -------------------- | --------- | -------------------------------------------------------------- |
| `--background`       | `#FFFFFF` | The page                                                       |
| `--foreground`       | `#0B0B0B` | Ink: text, rules, buttons. `--ink` and `--signal` are the same |
| `--gold`             | `#E9B626` | A fill under ink text, or text on ink. Never text on white     |
| `--muted-foreground` | `#595959` | Quiet text on white only. `--stone` is the same                |
| `--surface`          | `#F2F2F2` | Quiet panels and inline code only                              |
| `--hairline`         | `#C8C8C8` | Lines between table rows only. Structural lines are 3px ink    |
| `--destructive`      | `#B3261E` | Every error and refusal                                        |

`--signal` kept its name when it became ink, so a link or button written `text-signal` turned
black without an edit. Write new code with `text-ink` or no colour at all.

Contrast, measured: ink on white 19.68, ink on gold 10.48, gold on ink 10.48, grey on white 7.00.
Gold on white is 1.88 and grey on gold is 3.73, so gold is never text or a thin line on white,
and grey is never used on gold or on ink. On a gold band every word is ink. On an ink band text
is white and links are gold.

Use the band classes (`band`, `band-ink`, `band-gold`, `wrap`) rather than `text-white` or
`bg-black`.

## Typography

- **Encode Sans** for every word. The file is the variable one with the width axis
  (`encode-sans-latin-standard-normal.woff2`). The smaller weight-only file loads without an
  error and sets every headline narrow, so do not swap it in.
- **Sometype Mono** for code only: a command, a key, a reason code, an identifier. Never a label.
- Both are SIL OFL 1.1 and self-hosted from their `@fontsource-variable` packages, which carry
  the licence text. `font-rule.json` excuses no banned font. CI fails a pull request that adds one.

Headlines (`h1`, `h2`, `h3`, and anything with `font-display`) are weight 850 at 125% width,
letter-spacing -0.04em, line-height 1.08, balanced. The deepest letter and the tallest need 1.048em
between them, so anything tighter lets a `g` touch an `f` on the next line. Only the homepage
headline on a desk and `headline-band` are set at 0.96, because their own words never meet there.
Sizes, desktop then phone:

| Where                       | h1    | h2    | h3    |
| --------------------------- | ----- | ----- | ----- |
| Homepage and band headlines | 70/37 | 84/41 | 44/29 |
| Inner pages and docs        | 70/37 | 44/29 | 26/22 |

Between 701 and 1000px an `h1` is 52px. On a phone on its side titles are 40px.

The fonts load with `font-display: swap`, so a page is read before Encode Sans arrives. So that
nothing moves when it does:

- **Headlines and running text** are Encode Sans from the first paint. `src/assets/stand-in-headline.woff2`
  and `src/assets/stand-in-text.woff2` are the one weight and width each uses, cut from the package
  by `scripts/build-stand-in-fonts.py`. They are 7KB apiece and sit inside the stylesheet, which
  makes it about 14KB heavier over the wire. That buys the same line breaks on every device, with
  nothing to tune: no font on a phone or a computer is as wide as the headlines. A page still
  sends less than the look before this one, about 59KB of fonts for words against 69KB. The licence
  reserves the name Encode Sans, so the cuts have other names, and the licence text stays beside
  them.
- **Behind them** is a font already on the device, scaled so the same words fit on each line. It
  sets bold text and code, and the frame or two before the two cuts are ready. `ascent-override`
  and `descent-override` put the baseline where the real font puts it. The numbers are the ratio of
  the two fonts' letter widths, weighted by the letters the site's own pages use, with a scale of
  its own for each range that differs.

| Stand-in  | Font on the device                 | Small letters | Capitals, figures, marks | Space  |
| --------- | ---------------------------------- | ------------- | ------------------------ | ------ |
| Text      | Arial, or Liberation Sans on Linux | 101.6%        | 95%                      | 88.2%  |
| Bold text | Arial Bold, or its Liberation twin | 100.2%        | 100.2%                   | 90.5%  |
| Headlines | Arial Bold, or its Liberation twin | 120.7%        | 120.7%                   | 104.7% |
| Code      | Menlo, Courier New or their twins  | 96.7%         | 96.7%                    | 96.7%  |

An Android phone has no Arial, so its bold words are in its own font until the real one lands. That
font may not be named here: the font rule bans it, even as a stand-in.

The root route asks for the two cuts before the body, so they are ready for the first paint and not
the frame after it.

With both fonts held back 1.5 seconds or more, the layout shift was at most 0.0143 on 38 public
pages at 1440 and 390 wide, and 0.001 at 1280 and 412 (26 December 2026, the production build in
Chromium on Linux). Before the stand-ins it was 0.19 on the terms page. With no Arial, and Android's
system font in its place, it was at most 0.02 at 412 and 360. That last one is a stand-in for a
phone: no Android, Apple or Windows device has been measured. Measure again after changing a
weight, a width or a font.

Set the width of a text column in `rem` or `em`, never `ch`. A `ch` is the width of a zero in
whichever font is showing, so a column in `ch` changes width when the real font lands.

Body text is weight 430 at 19px (17px at 700px wide and below), line-height 1.45. A lede is
23px, or 21px beside the check form. Small print is 16px. Nothing is set below 14px:
`text-xs` is 14px and `text-sm` is 16px in this theme.

Links are ink, weight 600, with a 2px underline that is always there. An ink link has nothing
else to tell it from text, so never make the underline appear only on hover.

A label that carries information (a date, a count, a reason code) is sentence case at 16px,
weight 650 (`label-line`), placed after its heading. A label that only numbers or repeats the
heading is left out.

Never use a hardcoded `<br/>` in marketing text.

A reading column (`reading`, `prose-editorial`, an answer) is 43.5rem, about 75 characters. The page
column (`wrap`) is at most 112rem.

Set real quotation marks and apostrophes in the source. Where the words come from a file that is
also served as plain text (the answers, the error codes), `curly()` in `src/lib/curly.ts` sets
them as the page is drawn. Never use it on code.

## Buttons, fields and focus

`src/components/ui/button.tsx` is the one button: square, 3px ink border, weight 750. Hover
swaps fill and text. `variant="gold"` is for the one main action of a page, such as the homepage
check. A field has a 3px ink border and no shadow. Keyboard focus is a 3px outline, ink on white
and on gold, gold on an ink band.

A disabled or busy button is `#F2F2F2` with `#595959` text and a `#C8C8C8` border, never a faded
copy of itself. In the moment before the page is ready, a form's action keeps its own colour, so
it does not flash grey on every load.

Something that opens to show more is a `disclosure`: a 3px rule, a bold line and a plus that turns
to a cross. The browser's own triangle is never shown.

## Logo

- `src/components/site/Mark.tsx`: the mark, three bars on a base with square ends, drawn in the
  text colour. The header draws it 44px tall (34px on a phone), the footer 92px.
- `src/assets/legibility-wordmark-black.png`: the wordmark in ink, 574x166 on a clear ground.
  The header shows it 138px wide beside the mark, the footer 304px.

The black wordmark is made from the alpha channel of the master,
`src/assets/legibility-wordmark-new.png.png`, by `scripts/build-brand-assets.ts`. The master and
`legibility-icon-and-favicon.png` stay byte-identical to what was supplied. The doubled extension
is the name as supplied. Never recolour a logo file in CSS: draw a new file instead.

The home-screen icons are that drawing at its own proportions. The browser tab icon is the same
tall shape on whole pixels, so it stays sharp at 16. The browser icon, the home-screen icons, the two social cards and the email lockup are generated
by the same script from one drawing of the mark, ink on white. Every route's `head()` uses
`pageMeta()` (`src/lib/seo.ts`), which sets og:image to `public/og.png` (1200x630) unless the
route passes its own. The answer hub uses `public/og-answers.png`.

`public/email/legibility-logo-black.png` is the lockup the sign-in email files and the homepage
check email load.
`public/email/legibility-logo.png` is the earlier lockup on cream. Keep it until the hosted
sign-in emails have been switched, because emails already sent load it by name.

## The barcode

`src/lib/code128.ts` encodes text as Code 128, code set B, and `src/components/site/Barcode.tsx`
draws it as one SVG. It is a real symbol: a scanner reads the text back.

- Draw one only for an address the page is really about. Today that is `legibility.io` across the
  top of the homepage, the shopper's front page and the social cards, and the domain just checked
  on a result card.
  Not on index rows, findings pages or anywhere without a checked domain.
- Bars are ink on white, always. Never recolour, animate, crop or overlap it, and never invert
  it for an ink band.
- The drawing keeps a ten module white margin on each side inside itself. Do not trim it.
- Across the homepage its height follows the window's, so the field and its action are on the first
  screen from 1920x1080 down to a phone on its side. Only the height changes.
- It stretches to its box, and every bar stretches with it. On a result card it is hidden from a
  screen reader, because the same address is text beside it. On a result card it is shown only
  where a module gets about two device pixels (`.barcode-result` in `src/styles.css`). Narrower
  than that it did not read back in testing, so the address stays as text.
- After any change to its size or its container, decode it from a screenshot again.

## Shipped surfaces

### The homepage check

The homepage is for a catalogue owner. Its form accepts a public domain before
sign-in. Keep the label visible after typing and the cost and sign-in terms
near the field. The page checks the HTML before scripts run. A finding concerns
the homepage only. It cannot establish that a product is in stock, that a price
is correct or that an assistant will cite the shop. Use the server's reason
and observation time in the result, saved history and email.

The page opens with the barcode, then the headline as one black sentence. The reason sits on
the left and the form on the right, joined in one 3px frame with a gold action. They stack at
860px and below. The result opens full width under both. Keep the input, action and reading
together on a narrow screen. Below it the parts for a site owner come first: how the check works on
ink, then the questions on white. The parts for developers follow and say so in their headings: the
plans on gold, with one ink block for every thousand trusted reads a plan includes, counted from
`src/data/plans.json`, and how software asks us on ink. The weekly index is separate and uses its own dated records. A failed
or stale run needs a visible status.

### The front page that shows where the shopper stopped

Open since 27 December 2026 ([ai-shopper.md](ai-shopper.md)). It uses the shared
header, footer, bands, form and folds. `src/components/shopper/shopper.css` holds only what this
page alone needs: the marks, the record, the count and the empty table.

- An answer is told by shape first: a solid square is yes, an outline is not sure, a gold square with
  an ink bar across it is no, a small square is not tested. The word is always beside
  the mark or in the name of the control that holds it. Gold is a fill under ink here as elsewhere.
  No is not red, because a shop that sets a rule has done nothing wrong.
- The barcode is lower than on `/check`, so the result, the box to type in and the way to the limits are on
  the first screen of a desk. Its width never changes. It read back from screenshots at nine sizes
  from 320 to 1920 pixels wide on 27 December 2026.
- The bands run white (one shop's result), gold (how to check your own shop), white (the count), ink
  (what the test cannot tell and what the answers mean), white (the paid check to come), ink (for people
  who build assistants), white (who runs the test and the ways on).
- The homepage check, how it works, the plans and the questions are at `/check` while this page is on.
  Links to those parts of the homepage are sent on to `/check`.

### Mobile front door

`src/components/site/SiteHeader.tsx` has a working mobile nav: a hamburger
toggles the same links that show on desktop, sign-in included,
so sign-in is reachable on a phone. Do not ship a header that drops these on
mobile.

### Dashboard

The signed-in pages use the same look more quietly: white, ink and square, with no bands.
`.account-shell` in `src/styles.css` sets them: page titles are 44px (32px on a phone), section
headings 26px (22px), text 16px. The header is the mark and the black wordmark over a 3px ink
rule, with the address and an outline sign out button.

- Gold is only the one main action of a page: Create API key, Check a site when there are no
  saved checks, and the plan a visitor chose before signing in. Every other button is ink or
  outline.
- A frame (3px ink) goes only around a saved check, a new key and an admin form. Lists are
  `rows`: a 3px ink rule, then hairlines between rows. A measured count is `account-figures`:
  a rule, its name in `label-line`, then the figure.
- A key or a command is in Sometype Mono. An address, an account ID, a date and a count are not.
- An error or a refusal has a 3px `--destructive` border, as `ReadFailure` does.

`/dashboard` (`dashboard.tsx`) is a navigation shell over seven routes: Overview,
API keys, Usage, Billing, Webhooks, Metrics and Waitlist. Metrics and Waitlist
are labelled as admin tabs. Other members see an "admins only" message on each page. Waitlist holds two views, the waitlist itself and Trials (A8),
where an admin grants or ends a 30-day trial. Every link in the navigation is underlined and the
current route is bold, as in the docs. Navigation wraps above the content under 64rem. Keep the sign-out
button visible even with a long address. Check the example calls in the
dashboard and docs with a disposable key before shipping. Never point a sample at a domain
that does not resolve.

No page can be opened without a session, so look at them with a mocked one: seed the Supabase
session in `localStorage`, answer the browser's calls to the Supabase host and to `/_serverFn/`
from a script, and use invented rows. Never publish those screenshots.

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

### The practice street

`/practice` and `/practice/receipt` ([practice-street.md](practice-street.md)) use the shared header,
footer, bands, buttons and barcode, and `src/components/practice/practice.css` holds the rest under
`.practice`: the doorstep and its slider, the shop signs, the run drawn as bars and the paper receipt.

- The verdict and the doorstep are the first screen. The doorstep is a drawing made in Blender, with
  one picture for each number of parcels, so moving the slider moves the pile. Only one picture
  loads until somebody reaches for the slider.
- On `/practice` the first screen says what the street is and offers the errand to a person as well as
  to an agent, on a phone too. Each shop's band carries three of its own photographs.
- The five shops are other companies, invented here. Each has its own typeface, colours, shelves,
  photographs and manners, written in `src/practice/shops/`, `range.ts` and `till.ts`, and loads none of
  the site's styles. A black strip
  on every page says that the shop is made up. The site's rules about corners, tokens and small print
  stop at that strip.
- The front door is a page of its own. The parcel is one drawing until it is opened, and then a second
  one with whatever was bought standing in it.
- Some faults in the shops are the point: a tiny way to say no, a box over the page, pale text for
  machines. A live page never marks them. The replay rings each one in gold.

### The look-up, receipt and sealed pages

`/lookup`, `/receipt/<id>` and `/sealed/<id>` (`src/components/sealed/`) are switched off or
reached only by their own link (`docs-internal/shop-record.md`). They use the same bands. The
look-up form is the homepage's joined form. What a page said is `rows facts`: the label on the left,
the words on the right. The commands on a receipt wrap, so each can be read whole on a phone.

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

Last reviewed: 2026-12-26.
