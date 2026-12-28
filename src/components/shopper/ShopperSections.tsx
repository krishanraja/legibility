import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import {
  STATE_WORDS,
  buyButtonNote,
  chartOf,
  chosenNote,
  figuresSentence,
  shopperName,
  stepQuestion,
  tallyOf,
  typo,
  wholeWords,
  type Looked,
  type StepState,
  untestedSentence,
  type Visit,
} from "@/lib/shopper-view";
import { buttonVariants } from "@/components/ui/button";
import { Mark } from "./ShopperMarks";

/**
 * What the makers of three assistants say about a shop's robots.txt settings. Each line is their
 * own page put in plain words, read on the day below. Read the pages again before changing one.
 */
const READ_ON = "27 December 2026";
const MAKERS = [
  {
    assistant: "ChatGPT",
    says: "OpenAI, which makes ChatGPT, says these settings may not apply when a person has asked ChatGPT to open a page.",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    assistant: "Claude",
    says: "Anthropic, which makes Claude, says its programs follow these settings.",
    source:
      "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    assistant: "Perplexity",
    says: "Perplexity says its assistant generally ignores these settings when a person has asked it to open a page.",
    source: "https://docs.perplexity.ai/guides/bots",
  },
];

/** What a shop can check for itself today, without us, and what the setting does and does not do. */
export function OwnShop({ check }: { check: boolean }) {
  return (
    <section className="own band band-gold" id="own-shop" aria-labelledby="h-own">
      <div className="wrap">
        <h2 className="headline-band" id="h-own">
          How to check your own shop
        </h2>
        <div className="own-grid">
          <ol className="gets">
            <li>
              <h3>1. Look at your settings</h3>
              {check && (
                <p className="mb-3">
                  The quickest way is to <a href="#shop-input">type your shop’s address</a> in the
                  box at the top of this page. We will read the settings for you. Here is how to do
                  it yourself.
                </p>
              )}
              <p>
                Open your shop in a browser and add /robots.txt to the end of the address, for
                example yourshop.co.uk/robots.txt. This page tells automated visitors, such as
                search engines and AI assistants, which pages to stay out of.
              </p>
              <p className="mt-3">
                Look for a line that starts with “Disallow” and mentions your basket, cart or
                checkout, such as “Disallow: /basket”. If you find one, your shop is asking at least
                some of them to stay out.
              </p>
            </li>
            <li>
              <h3>2. Ask whoever runs your website</h3>
              <p>
                Did we choose this? Do we want AI assistants to be able to open our basket? The line
                may be there for an older reason, such as keeping the basket out of Google’s search
                results.
              </p>
            </li>
            <li>
              <h3>3. Decide what you want</h3>
              <p>
                If you let assistants in, customers who use one can get further with buying from
                you. If you ask them to stay out, the ones that follow your settings will not open
                your basket. Your web team can also let some in and ask others to stay out.
              </p>
            </li>
          </ol>
          <div className="makers">
            <h3>Does this setting stop ChatGPT?</h3>
            <p>
              Not always. The setting is a request, and the company behind each assistant decides
              whether to follow it. If you want to keep every assistant out, this setting is not
              enough. If you want assistants in, ask your web team to change it, because some of
              them do follow it.
            </p>
            <ul>
              {MAKERS.map((maker) => (
                <li key={maker.assistant}>
                  <b>{maker.assistant}.</b> {maker.says}{" "}
                  <a href={maker.source} rel="noopener noreferrer">
                    Read their page
                    <span className="sr-only"> about {maker.assistant}</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="small-print">We read these pages on {READ_ON}.</p>
            <h3 className="mt-8">How many people shop this way?</h3>
            <p>
              It is still a small part of all shopping, and it is growing fast. Adobe measures
              visits to shop websites in the United States. In November and December 2025 it counted
              almost eight times as many visits from AI tools as a year earlier.{" "}
              <a
                href="https://news.adobe.com/news/2026/01/adobe-holiday-shopping-season"
                rel="noopener noreferrer"
              >
                Read Adobe’s figures
              </a>
            </p>
          </div>
        </div>
        <div className="own-more">
          <h3>We can check your homepage now</h3>
          <p>
            This check does not look at your basket. It tells you whether your homepage gives AI
            assistants and search engines the basics about your business. It is free and takes a few
            seconds.
          </p>
          <Link to="/check" hash="check" id="check" className={buttonVariants({ size: "lg" })}>
            Check your homepage
          </Link>
        </div>
      </div>
    </section>
  );
}

const MEANINGS: Array<[StepState, string]> = [
  ["open", "Our test shopper could do this."],
  [
    "unclear",
    "We could not tell. For example, a cookie message was in the way or we could not find a price. It does not mean something is wrong.",
  ],
  [
    "shut",
    "The shop’s settings ask programs like ours not to do this, or the shop turned our test shopper away.",
  ],
  ["not_tried", "We did not check this."],
];

/** The limits as the server gave them, in full, with what each answer means beside them. */
export function LimitsBand({ limits }: { limits: readonly string[] }) {
  return (
    <section className="limits band band-ink" id="limits" aria-labelledby="h-limits">
      <div className="wrap limits-grid">
        <h2 className="headline-band" id="h-limits">
          What this test can’t tell you
        </h2>
        <ul className="limit-list">
          {limits.map((limit) => (
            <li key={limit}>{typo(limit)}</li>
          ))}
        </ul>
        <div className="howto">
          <h3 id="l-howto">What the answers mean</h3>
          <ul className="states small-print" aria-labelledby="l-howto">
            {MEANINGS.map(([state, meaning]) => (
              <li key={state}>
                <Mark state={state} />
                <b>{STATE_WORDS[state]}</b>
                <span>{meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const ORDER: StepState[] = ["open", "unclear", "shut", "not_tried"];

function Marks({ counts }: { counts: Array<[StepState, number]> }) {
  return (
    <div className="marks" aria-hidden="true">
      {counts.flatMap(([state, k]) =>
        Array.from({ length: k }, (_, i) => (
          <span key={`${state}${i}`}>
            <Mark state={state} />
          </span>
        )),
      )}
    </div>
  );
}

function Tally({ state, k, words }: { state: StepState; k: number; words: string }) {
  return (
    <span className="c">
      <Mark state={state} />
      <b>{k}</b> {words}
    </span>
  );
}

/** The count across every shop, question by question. Each square is one shop. */
export function Count({ visits, limits }: { visits: readonly Visit[]; limits: readonly string[] }) {
  const tally = tallyOf(visits);
  const chart = chartOf(visits);
  const whole = wholeWords(visits);
  const chosen = chosenNote(limits);
  const buy = buyButtonNote(visits);
  return (
    <section className="count band" id="count" aria-labelledby="h-count">
      <div className="wrap">
        <h2 className="headline-band" id="h-count">
          {tally.shops === 1
            ? "The result for the one shop we tested"
            : `Results for all ${tally.shops} shops`}
        </h2>
        <p className="lede mt-4">Each square is one shop.</p>
        <ol className="chart" style={{ "--sv-n": tally.shops } as CSSProperties}>
          <li className="row row-whole">
            <div className="row-name">
              <p className="step-line">
                <span className="name">Overall</span>
              </p>
            </div>
            <Marks
              counts={[
                ["open", tally.open],
                ["unclear", tally.unclear],
                ["shut", tally.stopped],
              ]}
            />
            <p className="counts small-print">
              {tally.open > 0 && <Tally state="open" k={tally.open} words={whole.open} />}
              {tally.unclear > 0 && (
                <Tally state="unclear" k={tally.unclear} words={whole.unclear} />
              )}
              {tally.stopped > 0 && <Tally state="shut" k={tally.stopped} words={whole.stopped} />}
            </p>
          </li>
          {chart.rows.map((row) => (
            <li className="row" key={row.n}>
              <div className="row-name">
                <p className="step-line">
                  <span className="name">{stepQuestion(row.step)}</span>
                </p>
                {row.n === 1 && chosen && <p className="q small-print">{chosen}</p>}
              </div>
              <Marks counts={ORDER.map((state) => [state, row.counts[state]])} />
              <p className="counts small-print">
                {ORDER.filter((state) => row.counts[state] > 0).map((state) => (
                  <Tally
                    key={state}
                    state={state}
                    k={row.counts[state]}
                    words={STATE_WORDS[state]}
                  />
                ))}
              </p>
            </li>
          ))}
        </ol>
        <div className="mt-8 max-w-[48rem] space-y-4">
          {buy && <p>{buy}</p>}
          {chart.untried.length > 0 && (
            <p>{untestedSentence(chart.untried, tally.shops === 1 ? "" : " at any shop")}</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The address people already write to about this site (terms, privacy and removal pages). */
const WRITE_TO = "founders@legibility.io";

/** What a shop could pay for later. It says plainly that it cannot be bought yet. */
export function Paid() {
  return (
    <section className="paid band" id="shops" aria-labelledby="h-shops">
      <div className="wrap split">
        <h2 className="headline-row" id="h-shops">
          Coming later: a daily check of your shop
        </h2>
        <div>
          <p className="lede">
            The results on this page are free. We are also planning a paid service for shops. It
            would test your shop and three competitors every day, and tell you when something that
            worked has stopped working.
          </p>
          <p className="mt-4">
            You cannot buy it yet and we have not set a price. If it would be useful to you, email{" "}
            <a href={`mailto:${WRITE_TO}`}>{WRITE_TO}</a> and tell us which shop you run.
          </p>
        </div>
      </div>
    </section>
  );
}

/** For the people who make assistants: the free answer, shown for the shop last looked up. */
export function Agents({
  looked,
  shown,
}: {
  looked: Looked;
  /** The result the page opened with, which stands in until the reader looks a shop up. */
  shown: Visit;
}) {
  const visit = looked.kind === "visit" ? looked.visit : shown;
  return (
    <section className="agents band band-ink" id="agents" aria-labelledby="h-agents">
      <div className="wrap split">
        <div>
          <h2 className="headline-row" id="h-agents">
            Are you building an AI assistant?
          </h2>
          <p className="mt-5">
            Your assistant can ask us about a shop before it goes there. Asking about a shop is free
            and you do not need an account. Here is an example.
          </p>
          <p className="ways">
            <Link to="/docs/mcp">See how to connect</Link>
            <Link to="/check" hash="pricing" id="pricing">
              Prices for developers
            </Link>
          </p>
        </div>
        <dl className="qa">
          <div>
            <dt>Question</dt>
            <dd>Can an AI assistant buy from {visit.shop}?</dd>
          </div>
          <div>
            <dt>Our answer</dt>
            <dd>{typo(visit.answer)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

/**
 * Who runs the test, where the numbers come from, and the ways on. Four links on this page carry
 * the names of the homepage's parts (check, pricing, method, faq), so a link to one of them from
 * anywhere on the site lands beside the way there even when the page's scripts do not run.
 */
export function About({ visits }: { visits: readonly Visit[] }) {
  const name = shopperName(visits);
  return (
    <section className="about band" aria-label="About Legibility">
      <div className="wrap split">
        <div>
          <h2>Who runs this test?</h2>
          <p className="mt-4">
            Legibility does. We test how well websites work with AI assistants. When our test
            shopper opens a page, it tells the shop its real name{name ? `, ${name}` : ""}. It
            follows the shop’s settings and never pretends to be a person.
          </p>
          {visits.length > 0 && <p className="mt-4">{figuresSentence(visits)}</p>}
          <p className="ways">
            <Link to="/about/bot">About our test shopper</Link>
            <Link to="/takedown">Ask us to remove your shop</Link>
          </p>
        </div>
        <div>
          <h2>About the homepage check</h2>
          <ul className="ways">
            <li>
              <Link to="/check" hash="method" id="method">
                How the homepage check works
              </Link>
            </li>
            <li>
              <Link to="/check" hash="faq" id="faq">
                Common questions
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
