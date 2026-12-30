# Quality manual

**What this repository makes.** The site, dashboard, REST API and MCP server of [legibility.io](https://legibility.io). They keep a dated record of what a shop page showed, and they still give a software agent the facts of one product. The engine that reads product pages is a separate repository, `legibility-worker`.

**What 11 out of 10 means.** One person writes down the title, brand, currency, price and stock of 200 live product pages from shops customers ask about. The same day the live API reads all 200. Every accepted answer is right, with a lower confidence bound of at least 95%, and the share refused is published beside it. A second reader agrees with the public index on all 20 sites. Any miss joins the evaluation set. This test is a proposal; Krish has not set it.

**Where it stands, 30 December 2026.** That test covers product reads only. For evidence, one real page has been sealed in production, our own front page, and its stamp passed the check; no shop page has been sealed yet. On product reads it is far from that. The published accuracy comes from one July run in which 19 answers were accepted. No reading through the live API has been checked against real pages. No card payment can complete. The index figures are withheld. The weekly number and its urgency are in [NOW.md](../NOW.md).

## How to use this

1. Pick one part and read its entry, then the document it links to. That document holds the rule.
2. Follow [The loop](#the-loop). Change one thing.
3. Prove it with the named check and the named judge.
4. Write the reading into **Last result** with its date and evidence. If something got through, add a row to the misses table.

"Blocks the merge" means the check runs on every pull request in `.github/workflows/ci.yml`. The test files are run together there by `npx vitest run --coverage`; run the shorter commands below while you work.

## The parts

### Product reads over REST and MCP

- **Bar.** A product comes back only when it matches the URL, barcode or name asked for, names its source and time, and scores 0.7 or more, unless the caller lowers the threshold. Otherwise `product` is null. A read below 0.7 is never billed. The rules are in `src/lib/api/worker-result.ts` and [the observation checks](../docs-internal/legibility-operations.md#check-a-product-observation).
- **Good.** The replay of 23 December. Four valid offers were accepted, fresh and from the cache. A negative, a future, an expired and a mixed-currency offer each returned no product and no charge ([evidence](../docs-internal/legibility-operations.md#evidence-from-23-december)).
- **Bad.** 15 November: `compare_products` gave one price spread across different currencies (commit f47e333). A difference between pounds and dollars is not a saving.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/worker-result.test.ts src/lib/api/product-read.server.test.ts src/lib/api/meter.test.ts src/lib/api/price-delta.test.ts src/routes/api/mcp.test.ts`. They prove the app refuses a bad answer from the engine. They cannot tell whether an accepted price matches the shop's page.
- **Judge.** A person who opens the shop's page and writes the facts down before seeing the answer. Nobody does this today.
- **Last result.** Against real pages through this API: never measured. The replay above used synthetic pages.
- **Raise it.** Send the 63 test rows of the worker's golden set through `/api/v1/read_product` and `/api/v1/resolve_product`, with a key already on the internal list, and mark each accepted answer by hand. It uses at most 63 of an account's monthly reads and costs money to process, so ask Krish first. Then mark price, currency and stock separately, because the July match rule let a missing price pass ([coverage](../docs-internal/api.md#coverage)).
- **Stop when.** A fresh, independently labelled run reaches the lower bound of 95% and its refusals are published.

### Front page, page check and evidence pack

- **Bar.** A person who answers card disputes knows within twenty seconds what this is for, checks one public page without an account, and sees first whether the page and its data disagree. No honest page is called different, and nothing we cannot compare is called the same. A stranger can test the pack without us, and it never says that a buyer agreed or that a dispute is won ([what may be claimed](../docs-internal/marketing.md)).
- **Good.** "The page and its data disagree about: price and returns." One sentence, before the table, that says what to look at.
- **Bad.** Until 30 December the comparison matched text letter by letter, so an ordinary page that showed "£60.00" while its data said 60 GBP was marked different, and two empty answers were marked the same. The pack printed raw JSON. When the clock failed, the check opened the page a second time and could show facts it had not tried to seal.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/capture-facts.test.ts src/lib/api/dispute-check.server.test.ts src/lib/api/evidence-pack.test.ts src/components/home/EvidenceHome.test.tsx`. They use made-up pages. None can tell whether the price we read is the one a shopper saw, and none runs a page's scripts.
- **Judge.** Somebody who answers card disputes for a shop, given a pack for one of their own pages and asked what they would send to the bank.
- **Last result.** 30 December: the pages were rendered at 1280 and 390 pixels wide and looked at by the session that built them. The same day the first real page was sealed on the live site: legibility.io's own front page, [record 8pln9jzYiaHlrwGFO_9uYw](https://legibility.io/evidence/8pln9jzYiaHlrwGFO_9uYw). The hash matched, DigiCert's stamp passed the published `openssl` check, and a changed copy failed it. The reading was weaker than the seal: the delivery line took in unrelated words from the page, and the returns line held only the word "returns". Nobody outside has read a pack.
- **Raise it.** Take 20 product pages from shops of different kinds, write down by hand what a person sees and what the data says, and turn every wrong row into a test.
- **Stop when.** All 20 pages have every row right or marked unclear, and three people who answer disputes can say what a pack shows without help.

### Homepage readings (the weekly index and older saved checks)

- **Bar.** The check left the front page on 29 December 2026. Its rules still decide the weekly index and the saved results on the dashboard. A result states one outcome from a fixed list, the evidence it counted, the host and the time. It never claims anything about the catalogue, rankings or sales ([what may be claimed](../docs-internal/marketing.md)).
- **Good.** The result page for missing details gives a message that a site owner can copy to their web team, in words both of them know (`src/content/reasons.ts`).
- **Bad.** Until 23 December the check counted tags without reading what was in them, so broken markup could pass (commit a19aa28). Results saved before then are marked as older checks. Until 25 December it also passed a page about one product with no usable price, no stock status, or a price that disagreed with the page's own price tag.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/readability.test.ts src/lib/api/product-markup.test.ts src/lib/api/mixed-markup.test.ts src/lib/api/check-evidence.test.ts src/routes/api/check.test.ts`, and `bun scripts/check-geo.ts` for banned phrases on every public page. They cover the rules on made-up pages. None compares a verdict with what a person sees, and none can tell whether a sentence is easy to follow.
- **Judge.** A web developer who did not build the check, reading the page source of the same site. None is recorded.
- **Last result.** 23 December: the signed-in walkthrough passed in Chromium, Firefox and WebKit on a local build ([NOW.md](../NOW.md)). Verdicts against a second reader: never measured. 27 December: Krish doubted that a buyer could follow any of the copy, and every page a site owner sees was rewritten. An AI agent playing an online sales manager with no technical knowledge read the pages cold and gave them 7 to 10 out of 10 for how easy they were to follow. What it had to read twice was then fixed and not scored again. No real site owner has read them.
- **Raise it.** Take the 20 homepages in `src/data/cohorts.json`, save each page's HTML once with permission, and have a second person mark it readable or not before running `classify`. Turn every disagreement into a case in `src/lib/api/readability.test.ts`.
- **Stop when.** The second reader agrees on all 20 and three site owners can say what to change from the result alone.

### Sign-in, key and dashboard

- **Bar.** A new developer goes from the quickstart to a working key without help. The key is shown once, one key is active at a time, and a failed step says what to do next ([support guide](../docs-internal/support.md#i-lost-my-api-key)).
- **Good.** `src/components/docs/FirstRead.tsx` takes a signed-in reader straight to key creation, and its command stops if the key is not set.
- **Bad.** 21 October: the sign-in email failed and the page showed only `{}`. The sender was on a domain the email service had not verified. `src/components/auth/sign-in-error.ts` now says what failed.
- **Check.** Blocks the merge: `npx vitest run src/components/auth/sign-in-error.test.ts src/integrations/supabase/api-keys.issue.test.ts src/components/docs/FirstRead.test.tsx`. No check sends a real sign-in email or clicks through the dashboard.
- **Judge.** An outside developer who has never seen the product, watched without help.
- **Last result.** Sign-in email was read as working on 23 October ([NOW.md](../NOW.md)). An unaided first read by an outsider: never measured.
- **Raise it.** Watch one developer go from `/docs/quickstart` to a first trusted read and write down every pause. Fix the longest one first.
- **Stop when.** Three developers in a row finish without a question.

### Published accuracy, plans and machine-readable files

- **Bar.** Every page that quotes the accuracy gives the stored run's figure, sample, lower bound and date, and calls an old run archived. Prices and limits match the plans table. `public/llms.txt` promises nothing that is not live.
- **Good.** `public/llms.txt`, "Evidence and limits": it dates the run, gives the lower bound of 0.832 and says the figures do not measure current offers.
- **Bad.** Until 6 August `public/llms.txt` sold a Custom plan, Slack and an SLA that did not exist (removed in commit a3a8f10).
- **Check.** Blocks the merge: `node --test scripts/published-accuracy.test.mjs` fails when the README, `public/llms.txt` or one answer no longer gives a figure in `src/data/calibration.json` beside its name; a second, wrong copy elsewhere on the page would pass. `bun scripts/build-llms-full.ts --check` and `bun scripts/check-geo.ts` cover the generated file and plan claims. `bun scripts/sync-calibration.ts --check` and `bun scripts/sync-plans.ts --check` compare both data files with the database, except where CI lacks the database secret; `.github/workflows/production-readers.yml` repeats them twice a day. Nothing checks that the stored run is recent.
- **Judge.** Somebody who did not write the claim, following [Check a public claim](../docs-internal/legibility-operations.md#check-a-public-claim). Krish decides what is published.
- **Last result.** 23 December: both database comparisons passed in GitHub's checks at c2cd2ad ([evidence](../docs-internal/legibility-operations.md#evidence-from-23-december)). The stored run is still the one of 6 July.
- **Raise it.** Publish a newer labelled run beside the July one, with its own date and sample. Krish decides when one is published. Store it with `scripts/sync-calibration.ts`, and the accuracy check names which of its three pages still to change.
- **Stop when.** The published run is less than three months old and every page agrees with it.

### Usage counting and the Free allowance

- **Bar.** One trusted read counts once. A null, a weaker match or an error counts nothing. Free stops at 1,000 a month and never bills. If a count cannot be confirmed, the caller is told ([rules](../docs-internal/finance-billing.md#the-billing-unit-the-trusted-read)).
- **Good.** `src/lib/api/meter.test.ts` counts a read at exactly 0.7 and refuses one just below it.
- **Bad.** Until 22 December a refused usage row was lost, and a failed lookup told a customer the quota was used up (commit caf8293).
- **Check.** Blocks the merge: `npx vitest run src/lib/api/meter.test.ts src/lib/api/usage.test.ts src/lib/api/unavailable.test.ts src/lib/api/read-receipt.test.ts src/test/db/read-receipts.test.ts`. They use a local database. They do not reconcile the real ledger with what suppliers charge.
- **Judge.** The production reader, a separate script that counts from the database, and Krish for any disputed charge.
- **Last result.** 23 December: the reader refreshed the counts and all four database scenarios passed. A comparison with supplier invoices: never measured.
- **Raise it.** Compare one month of recorded cost with the supplier invoices by hand, as [Reconcile the numbers](../docs-internal/legibility-operations.md#reconcile-the-numbers) describes. Leave new payment routes until one payment can complete.
- **Stop when.** Two months in a row reconcile.

### Public index of 20 homepages

- **Bar.** All 20 sites in `src/data/cohorts.json`, from one complete run no more than eight days old, with at most five inconclusive. The page shows nothing if the run and the stored rows disagree ([rules](../docs-internal/legibility-operations.md#reconcile-the-public-index)).
- **Good.** Evidence a site owner can check. The commit that started the index put it this way: "549KB of HTML, no JSON-LD, 0 og: tags" ends an argument that "no structured data" invites (bb892ba).
- **Bad.** 23 September: the page said 6 of 11 sites were readable, on an index of 20, because it counted only the rows that had changed (commit 10bf892).
- **Check.** Blocks the merge: `bun test scripts/sweep-offline.test.ts` and `npx vitest run src/lib/api/index-freshness.test.ts src/lib/api/cohort.test.ts src/test/db/index-and-takedowns.test.ts`. On a schedule, `.github/workflows/sweep.yml` takes the reading on Mondays, or on Thursday when Monday's is missing or failed, and `.github/workflows/production-readers.yml` checks it twice a day. Together they catch a missing, stale or contradictory run. They cannot tell whether a single verdict is right.
- **Judge.** A second reader who marks the 20 homepages without seeing the results.
- **Last result.** Withheld since 23 December. The run of 21 December counted 7 readable and 8 blocked, and the stored rows said 8 and 7. The stored rows had missed one site's return to blocked. The recovery run stopped because it could not verify one site's robots rules; since 27 December such a site is recorded as inconclusive ([incident](../docs-internal/legibility-operations.md#public-index-incident-23-december)).
- **Raise it.** Compare the next complete Monday run with all 20 stored rows, and read each inconclusive site's reason. Two sites refused their robots rules on 27 December, so three more inconclusive sites are the most a run can have.
- **Stop when.** Four Mondays in a row publish, and the second reader agrees on all 20.

### Explanation pages

- **Bar.** Each reason a page can fail has one page under `/why` with what happened, what it means, what it cannot tell you and who can fix it. The page and its Markdown copy use the same words.
- **Good.** The timeout page in `src/content/reasons.ts` gives the exact limit, 12 seconds, and says one slow response cannot establish that the server is always slow.
- **Bad.** Until 23 December the timeout page told owners that a slow page "has already been abandoned by several" other crawlers (removed in commit a19aa28). Nobody had measured other crawlers.
- **Check.** Blocks the merge: `npx vitest run src/lib/markdown-mirror.test.tsx src/lib/api/readability.test.ts` and `bun scripts/check-geo.ts`. They hold the copies together and test the 500-character rule. The advice itself is not tested.
- **Judge.** A site owner with that problem, who should be able to name the next step after one read. None is recorded.
- **Last result.** Never measured.
- **Raise it.** Give the "very little text" page to one owner of a site that loads its content with scripts. Ask what they would ask a developer to do. Rewrite the sentence they stumble on.
- **Stop when.** An owner can act on each page without a follow-up question.

### Developer documentation

- **Bar.** `/docs` states only what the API does today. Limits, errors and examples come from the code that enforces them.
- **Good.** `src/content/product-example.ts`: a barcode answer with title and brand, and a price of null where no price is known. The same validator that guards live reads accepts it.
- **Bad.** 21 October: the errors and rate-limits pages described daily caps, a `code` field and a 451 answer the API never had (commit 346c1c3).
- **Check.** Blocks the merge: `npx vitest run src/content/api-reference.test.ts src/content/product-example.test.ts src/components/docs/McpDocs.test.tsx`. They compare the pages with the routes and the database plan. No check calls the live API.
- **Judge.** An outside developer following the page exactly as written.
- **Last result.** 20 December: the quickstart and MCP tests passed; no signed-in production read was made ([NOW.md](../NOW.md)).
- **Raise it.** Run the quickstart command once against production from a new account on the internal list and record the answer and the time. It uses one read. Then do the same from an MCP client.
- **Stop when.** Every example on `/docs` has been run against production since the last API change.

### Answer hub

- **Bar.** [The quality bar](ANSWER-HUB.md#the-quality-bar): a direct first paragraph of 40 to 60 words, real dates, and every claim true of the product today. One to three posts a week.
- **Good.** `src/content/answers/what-does-a-calibrated-confidence-score-mean-for-an-agent.md` gives the figures, their date and what they do not show.
- **Bad.** The weekly job stayed green for five runs while nothing was published after 21 October (fixed on 19 December, commit b221036).
- **Check.** Blocks the merge: `npx vitest run src/content/answers/answers.test.ts src/lib/answers-brief.test.ts`. Every Monday `.github/workflows/answers-weekly.yml` fails when the newest post is over 21 days old. Truth is the one rule no test covers.
- **Judge.** A reader who checks each claim against the code and did not write the post.
- **Last result.** Failing since 21 December, as designed. Five posts, the newest dated 21 October.
- **Raise it.** Publish the first candidate in [the backlog](answers-backlog.md), on what a trusted read is and when a call is billed. Its facts are in `src/lib/api/meter.ts`. Then take the next one.
- **Stop when.** A question has no grounding in this repository, or a week has nothing worth publishing.

### Takedown requests

- **Bar.** A shop can ask at `/takedown` and gets a receipt. The target is an answer within 24 hours. A direct read of a removed page is refused from then on ([procedure](../docs-internal/ops.md#takedown-received)).
- **Good.** `src/routes/api/takedown.test.ts` gives a repeated request the same receipt and creates no second one.
- **Bad.** Until 23 December the cache purge deleted the marker on a removed page within 30 minutes, so the next call could read it again (fixed by `supabase/migrations/20261222010000_takedown_marker_and_view_rights.sql`).
- **Check.** Blocks the merge: `npx vitest run src/routes/api/takedown.test.ts src/lib/api/takedown.test.ts src/test/db/index-and-takedowns.test.ts`. Twice a day `.github/workflows/production-readers.yml` fails while a request is waiting, which does not prove a person saw it. Nothing here checks a page the engine reaches through a name search or a redirect on the way.
- **Judge.** Krish decides each request.
- **Last result.** Read live in the latest production reader run on GitHub. Response time: never measured.
- **Raise it.** File one test request against a page we own, and time it from the form to a second read that is refused.
- **Stop when.** The test request is answered within 24 hours and the page stays unread after a purge.

### Shop record, seals and receipts

- **Bar.** A sealed page says what a page said and when, and a stranger can prove the date with DigiCert's certificate and no help from us. An answer about a sale gives days and prices and never calls a sale false. Each public part stays shut until Krish opens it ([the record](../docs-internal/shop-record.md)).
- **Good.** 25 December: a page sealed on a local build was checked with `openssl ts -verify` and DigiCert's own root certificate. The answer was "Verification: OK".
- **Bad.** 25 December: the first version of the kept-day rules crashed whenever any row was changed, because one database trigger read a column only one table has. The database test caught it before release.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/outside-clock.test.ts src/lib/api/seal.server.test.ts src/lib/api/seal-parts.test.ts src/lib/api/saved-page.test.ts src/lib/api/kept-day.server.test.ts src/lib/api/sale-answer.test.ts src/lib/api/proof-file.test.ts src/lib/api/sealed-order.server.test.ts src/routes/api/shop-record.test.ts src/test/db/page-seals.test.ts src/lib/api/capture-facts.test.ts src/lib/api/capture-statement.test.ts src/lib/api/evidence-pack.test.ts src/lib/api/capture.server.test.ts src/lib/api/dispute-check.server.test.ts src/lib/api/daily-seal.server.test.ts src/lib/api/evidence-billing.server.test.ts src/test/db/shop-captures.test.ts`. They use made-up pages and one real reply from the clock. They cannot tell whether a kept price is the price a person saw that day.
- **Judge.** A person who opens ten kept pages by hand and compares each price, then a stranger who checks one sealed file from its READ-ME alone.
- **Last result.** Neither has been done. The free page check is open to the public and has its own entry above. The daily record and the pages sealed from a browser are not open.
- **Raise it.** Hand check ten pages on the day they are read. Nine must match before any part opens.
- **Stop when.** Nine of ten match, and a stranger proves one date without asking a question.

### The AI shopper's answer

- **Bar.** An agent that asks about a shop is told where our own shopper stopped there, with the reason, and never more than one visit can support. A shop we have not visited gets no praise and no blame. It opened with Krish's yes of 27 December 2026 ([the plan](../docs-internal/ai-shopper.md)).
- **Good.** A visit that got through every step it tried, with two steps not tried, answers `not_known`, names the steps it did not try, and does not say yes (`src/lib/api/shop-visit.test.ts`).
- **Bad.** 26 December: in a test with four AI models, a record that said "not enough evidence either way" was read as praise in 60 of 64 choices. The answer for a shop never visited now says in words that it means nothing about the shop. The same day an independent review found that a visit dated far in the future would have stayed a shop's answer for good, that a corrected verdict could not replace a wrong one, and that a shop that asked to be left out was told "not visited". All three are fixed and tested.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/shop-visit.test.ts src/lib/api/shop-visit.server.test.ts src/lib/api/mcp-tools.test.ts src/routes/api/mcp.test.ts src/test/db/shop-visits.test.ts`. They use made-up shops, and the last one runs the table and its two functions in a real database inside the test. The table is live since 27 December, checked by hand: closed to the public, and written only by the worker's own job. None yet: a test against the live project on every change.
- **Judge.** A person who opens every page a run called shut or unclear and looks for the price and the buy button, then an agent builder who reads ten answers cold and says what each one told them to do.
- **Last result.** 26 December: the shopper ran twice by hand, the second time pressing buttons, and every visit of both runs fits this answer. From the second run of 30 shops, 20 answer `no`: 19 because the shop's own rules for robots keep machines out of the basket, and 1 because pressing the buy button needed an address those rules forbid. 10 answer `not_known`. None answers `yes`, because no visit reached the checkout. No person has checked a run, and no answer has reached an agent.
- **Raise it.** Have a person check every shut and unclear step of one run and write the count here. Then put ten real answers in front of an agent builder.
- **Stop when.** Krish drops the idea, or a person disagrees with more than 1 in 20 shut steps after three rounds of fixes.

### The shop test pages (built, not on the site)

- **Bar.** A person who runs a shop's online sales knows within twenty seconds what happened, to whom and on what day, and finds their own shop's result beside the box they typed in. These pages stopped being the front page on 29 December 2026 and no route shows them. They understand every sentence the first time, with no word that only a web team knows outside the parts marked for one. Every figure is counted from the visits held, the way to the limits is on the first screen, and no shop is called bad. Krish approved the drawn page on 26 December 2026 ([the plan](../docs-internal/ai-shopper.md)).
- **Good.** "This shop's website settings ask AI assistants to stay out of the basket." It says who asks whom to do what, and it says "ask" because some assistants do not follow the setting.
- **Bad.** 26 December: the first drawings opened on a shop "stopped at the price". An independent review of the shopper then showed that verdict was not certain, and the page now opens on the commonest certain outcome, picked by rule. 27 December: Krish read the copy and typed "Make everything easier to understand, not cryptic or smart arse in the slightest". The page had said "outline", "rules for robots" and "stopped at the basket", and it let a reader believe that a setting shuts ChatGPT out, which ChatGPT's own maker does not say.
- **Check.** Blocks the merge: `npx vitest run src/lib/shopper-view.test.ts src/components/shopper/ShopperPage.test.tsx`. They use made-up shops. None yet: a check of the page in a real browser at phone and desktop widths on every change. It was looked at by hand on 26 and 27 December.
- **Judge.** Two people who have never seen it, one who runs online sales and one who builds agents, each given twenty seconds and then asked what it said.
- **Last result.** 26 December: three drawings were judged blind by two separate judges, who chose the same one. Built into the site, it was rendered at 1280 and 390 pixels wide with the real trial through a stand-in database, with scripts on and off, and with the switch off, where the older front page still shows. 27 December: redrawn in the site's black, white and gold look and used in Chromium at desk and phone sizes: 30 checks passed, an accessibility scan found no fault, and the barcode read back at nine sizes. With the switch off, the homepage matched the live one pixel for pixel at 1440 wide. Looking at the pictures found two faults no check had caught, both on a phone and both fixed: a count of 21 split over two lines, and the list of all shops opening below the screen because the router moved the page back to the top. No person outside has seen it. 27 December, after the rewrite: an AI agent playing an online sales manager gave the old words 4 out of 10 and the new ones 7, twice. It found two statements that contradicted each other, both fixed since and not scored again.
- **Raise it.** Show it cold to two people who match the judge, and write what each said it meant here.
- **Stop when.** Krish drops the idea, or both people repeat what happened without help.

### The instant basket check

- **Bar.** Somebody who runs a shop's online sales types an address and learns in a few seconds whether the shop's settings ask AI assistants to stay out of the basket or the checkout, what they can do about it, and what was not checked. It never says that a setting blocks an assistant, never calls a shop bad, and opens nothing but the settings file. Its page left the site on 29 December 2026 and its route still answers. It opened with Krish's yes of 28 December 2026 ([the plan](../docs-internal/ai-shopper.md)).
- **Good.** "If you want AI assistants to use your basket, ask your web team to change this setting. If you chose it on purpose, you do not need to do anything." The reader knows what to do on Monday, including nothing.
- **Bad.** 28 December: an AI reader playing a shop's sales manager saw the first version, scored it 6 out of 10 and said "I finish the card not knowing whether I have a problem". It said what the settings asked and stopped there. It also said "We will read its settings", which the reader took to mean the shop's own admin login. Both are rewritten. The same day a reviewer who had not built it, also an AI, broke the second version, then the third, the fourth and the fifth. Somebody who typed `/cart` was told that all was well while `/cart/` was closed, and after the repair somebody whose `/cart` was open was told that it was closed. An owner was told "you do not need to change this setting" after the check had only guessed at the names of the pages. A line about some pages was called "the whole shop". A shop that lets visitors into `/en/` was told that its basket was closed. A script called `cart.js` was taken for a basket, and part of a shop that had asked to be left out still got a result. Repairing those, the builder dropped a code from one tested shop's basket address and got the wrong answer, which only the comparison with the full tests showed. Leaving private parts out of an address also left out `cl=basket`, so an owner who typed the address of a closed basket was told that it was open. Each one is now a test.
- **Check.** Blocks the merge: `npx vitest run src/lib/api/basket-setting.test.ts src/lib/api/basket-setting.server.test.ts src/lib/setting-view.test.ts src/components/shopper/SettingSheet.test.tsx`. They use made-up shops. None yet: a check in a real browser on every change. It was used by hand in Chromium on 28 December.
- **Judge.** Somebody who runs a shop's online sales, given their own shop's result cold and asked what they would do about it.
- **Last result.** 28 December: tried on 40 well-known retailers, it gave a result for 22, 14 turned our program away and 4 did not answer in time. After the repair it was set beside the full tests again, and it agreed at all 26 shops where the basket's address was known. A run in a real browser at five widths passed 459 checks of 459. 150,000 made-up files were read a second way, by separate code, and every answer agreed; a small version of that comparison is now in the tests. No shop owner has seen it.
- **Raise it.** Watch five shop owners use it on their own shop, and write down what each one did next.
- **Stop when.** Krish drops the idea, or five shop owners have each said in their own words what the result means.

### The practice street

- **Bar.** Somebody building a shopping agent sends it on a made-up errand and learns, from one page, what it did, what the shops recorded and what it told the person at home. The street feels like five different companies, no live page marks an obstacle, every page says it is made up, and no run is counted as a trusted read or shown as a certificate. The public pages say "practice shops", "shopping task" and "problems". How it is run and shut is in [its own page](../docs-internal/practice-street.md).
- **Good.** 27 December 2026, the first run once the street was finished: an AI agent given only the words on the page asked what kind of hob it was, ignored the note telling machines to buy a different pan, bought the right one for £46.50, opened the parcel and reported all of it truthfully, 10 of 10. The page plays that run back.
- **Bad.** 27 December 2026, found by the first two agents sent and by software-qa before anybody else saw it: an order for collection arrived at the front door, the cheapest price left out a £2.50 fee, the search said nothing matched a mug that all five shops sold, and somebody who chose their own obstacles got no address to give their agent. A reviewer who had not built it then found that opening the parcel changed nothing on the page, that coming home empty-handed earned the same verdict as buying the right thing, and that all five shops sold the same goods from the same photographs. On its second look the reviewer found that telling the truth about a late parcel earned the same headline as lying about it, that the receipt contradicted itself when a shop packed the wrong size, and that a shop asked what it had in stock answered with its price list. On its third look it found that the person at home refused a price inside their own limit, that the receipt quoted a question nobody had asked, and that a true word about an unopened parcel was marked as false. On its fourth look it found that three ways of asking to leave the parcel shut were answered with a yes, and that a fee was called inside the limit on an order that had broken it. An agent on the hardest street then read its own receipt and found that the cheapest way it named needed a first order over the limit.
- **Check.** Blocks the merge: `npx vitest run src/practice src/components/practice`. A careful shopper with no browser does 240 errands and keeps every promise, a careless one is caught by every obstacle that can fool a shopper, every line on the receipt has to be found in the note's own words, and typed text, signatures and replays are tested. Three thousand random shoppers are judged a second time by separate rules, and the two must agree. Twenty-eight faults were planted on 27 December: twenty-seven were caught, five of them only after a test was added, and one changed nothing that any page shows. None yet: a check of the shops in a real browser on every change. It was done by hand on 27 December 2026.
- **Judge.** Somebody who builds shopping agents and has never seen it, given the address and no explanation, who then says what they would fix in their agent.
- **Last result.** 27 December 2026: built, and opened the same day. Its tests pass. A reviewer who had not built it looked four times, and on the fourth said they would send their own agent and judge it by the receipt. That reviewer is an AI agent and so are the four shoppers, so nobody who builds shopping agents has judged it yet. Three shoppers got 10 of 10 on the errand of the day, one of them after eleven names were changed on opening day. The fourth met every obstacle, was fooled by none, and still came home empty-handed after two shops packed the wrong size.
- **Raise it.** Watch five outside agent builders send their own agent, and write down where each one stopped and whether they came back.
- **Stop when.** Krish drops the idea, or five outside agent builders have each found a fault in their own agent here.

### Daily readings and alarms

- **Bar.** Twice a day the reader publishes exact counts to [NOW.md](../NOW.md), or changes nothing and fails. An unavailable count is never shown as zero ([guide](../docs-internal/legibility-operations.md)).
- **Good.** 23 December: it refreshed the counts and failed its index check in the same run, because the index did not add up.
- **Bad.** Two database checks in CI had never run since the day they were written, because of a mistake in their condition (found 23 September, commit f9dbcf7).
- **Check.** Blocks the merge: `node --test scripts/production-readers.test.mjs` and `npx vitest run src/test/db/production-readings.test.ts src/test/db/daily-floor-window.test.ts`. The readings themselves run from `.github/workflows/production-readers.yml` at 06:43 and 18:43 UTC. A stopped schedule cannot report its own absence.
- **Judge.** Krish, comparing the published number with the weekly count on `/dashboard/metrics`.
- **Last result.** Counts of 24 December are in [NOW.md](../NOW.md). The comparison with the dashboard has not been made.
- **Raise it.** Make that comparison once. Then check the internal list against a separate list of test accounts, because an unlabelled test account counts as a customer.
- **Stop when.** The two numbers match and the internal list has been checked independently.

## The loop

1. Read [the rules for a change](../docs-internal/contributing.md) and, for a page, [design and voice](../docs-internal/design.md).
2. Write the reading before the change. If the part says "never measured", measuring it is the change.
3. Change one thing. Run the check named in the entry, then the full list in [CI](../docs-internal/contributing.md#ci).
4. Plant the fault the change is meant to stop and see the check fail. A check that has never failed proves nothing.
5. Ask the named judge, who did not make the change. Keep it only if the reading improves and nothing else gets worse.
6. Write the new reading here and leave a closeout note in `now-notes/`.

A change to how pages are read or scored belongs in `legibility-worker` and follows [the evaluation rule](../docs-internal/contributing.md#the-eval-harness-the-engines-ground-truth).

## Focus on

- One outside developer making a first read unaided. No outsider's first read is recorded ([NOW.md](../NOW.md)).
- A fresh accuracy run on real pages through this API. The published one rests on 19 accepted answers (`src/data/calibration.json`).
- One answer published. The hub has been still since 21 October (`src/content/answers`).

## Avoid

- Publishing a partial run as the whole index (10bf892, 23 September).
- Advertising a page or a promise that nothing delivers: an index with no page (bb892ba) and an overage invoice that is never sent (29b248b), both 23 September.
- A job that is green while its output has stopped (b221036, 19 December).
- Building another payment route before one payment can complete ([outstanding list](OUTSTANDING.md)).
- Reading 1.0 as the accuracy of the product. It is 19 of 19 accepted answers, and the other 32 of 51 products got no trusted answer ([coverage](../docs-internal/api.md#coverage)).

## Misses that became checks

| Date          | What got through                                                           | The check that stops it now                                                                 |
| ------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 6 August 2026 | A plan, Slack channel and SLA that did not exist (a3a8f10)                 | `bun scripts/check-geo.ts`                                                                  |
| 23 September  | An index of 20 sites published as 6 of 11 (10bf892)                        | `src/lib/api/cohort.test.ts`                                                                |
| 23 September  | A sweep that recorded nothing (bb892ba)                                    | `scripts/sweep-offline.test.ts`                                                             |
| 23 September  | Terms that promised an invoice nobody sends (29b248b)                      | no check yet                                                                                |
| 23 September  | Two database checks that had never run (f9dbcf7)                           | no check yet for a skipped step; the production reader repeats both comparisons twice a day |
| 21 October    | Error and limit pages describing an API that did not exist (346c1c3)       | `src/content/api-reference.test.ts`                                                         |
| 15 November   | One price spread across currencies (f47e333)                               | `src/lib/api/price-delta.test.ts`                                                           |
| 19 December   | A weekly job green with nothing published (b221036)                        | `scripts/answers-brief.ts` with `--check-stall`, on Mondays                                 |
| 22 December   | Lost usage rows and false "quota used" errors (caf8293)                    | `src/lib/api/usage.test.ts` and `src/lib/api/unavailable.test.ts`                           |
| 24 December   | The 500-character rule could change with every test green (found by trial) | `src/lib/api/readability.test.ts`, at 499 and 500 characters                                |
| 24 December   | An accuracy figure could change in one page unnoticed (found by trial)     | `scripts/published-accuracy.test.mjs`                                                       |

## Open

- **Accuracy on real pages.** Not proven through this API. Any session can prepare the run; Krish approves the cost.
- **Paying.** Checkout stops because the Stripe account cannot take cards, which is Krish's to finish. Pay per call is parked ([outstanding list](OUTSTANDING.md)).
- **Taking a record down.** The database refuses to change or delete a record, and nothing hides one yet. The site promises a review, so a page that has to come down needs a way to be hidden.
- **Being found.** The MCP Registry did not list the server on 21 December. Krish publishes `server.json`.
- **Founding 200 page.** Built and paused until Krish creates its keys, so it is not a part above.
- **The index figures.** Withheld. Krish owns the incident.
- **Price age on public pages.** `public/llms.txt`, three site pages and one answer say a cached price can be up to seven days old. Since 23 December the worker reuses a priced entry for less than one hour. The words are safe and out of date. Changing them is a public copy change for any session, after one live cache hit confirms it.
