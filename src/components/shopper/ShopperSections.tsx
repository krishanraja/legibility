import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import {
  STATE_WORDS,
  agentName,
  agentNote,
  chartOf,
  chosenLimit,
  countLabel,
  countSentences,
  figuresSentence,
  frameNote,
  noPurchaseSentence,
  notesOf,
  numberWord,
  shopperName,
  tallyOf,
  typo,
  visitedWords,
  wholeQuestion,
  wholeWords,
  type Looked,
  type StepState,
  type Visit,
} from "@/lib/shopper-view";
import { Mark } from "./ShopperMarks";

/** The limits as the server gave them, in full, with how to read a record beside them. */
export function LimitsBand({ limits }: { limits: readonly string[] }) {
  return (
    <section className="limits band band-ink" id="limits" aria-labelledby="h-limits">
      <div className="wrap limits-grid">
        <h2 className="headline-band" id="h-limits">
          This small trial has {numberWord(limits.length)}{" "}
          {limits.length === 1 ? "limit" : "limits"}.
        </h2>
        <ol className="limit-list">
          {limits.map((limit, i) => (
            <li key={limit}>
              <span className="k" aria-hidden="true">
                {i + 1}
              </span>
              <span>{typo(limit)}</span>
            </li>
          ))}
        </ol>
        <div className="howto">
          <h3 id="l-howto">How to read a record</h3>
          <ul className="states small-print" aria-labelledby="l-howto">
            <li>
              <Mark state="open" />
              <b>open</b>
              <span>The shopper got through this step.</span>
            </li>
            <li>
              <Mark state="unclear" />
              <b>unclear</b>
              <span>
                The shopper could not find a price or a button, or something stood in the way. It is
                not a fault.
              </span>
            </li>
            <li>
              <Mark state="shut" />
              <b>shut</b>
              <span>The shop’s own rules say no or the shop refused, and the shopper stopped.</span>
            </li>
            <li>
              <Mark state="not_tried" />
              <b>not tried</b>
              <span>The step was left alone in this trial.</span>
            </li>
          </ul>
          <dl className="terms small-print">
            <div>
              <dt>rules for robots</dt>
              <dd>A public file in which a shop says where machines may and may not go.</dd>
            </div>
            <div>
              <dt>outline</dt>
              <dd>
                The list of headings, buttons, links and words that a machine reads in place of the
                picture a person sees.
              </dd>
            </div>
            <div>
              <dt>data for machines</dt>
              <dd>Product information that a shop puts inside its page for software to read.</dd>
            </div>
          </dl>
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

/** The count across every shop, step by step. Each mark is one shop. */
export function Count({ visits, limits }: { visits: readonly Visit[]; limits: readonly string[] }) {
  const tally = tallyOf(visits);
  const chart = chartOf(visits);
  const whole = wholeWords(visits);
  const chosen = chosenLimit(limits);
  return (
    <section className="count band" id="count" aria-labelledby="h-count">
      <div className="wrap">
        <h2 className="headline-band" id="h-count">
          {tally.open} of the {tally.shops} {tally.shops === 1 ? "shop was" : "shops were"} open at
          every step the shopper could check.
        </h2>
        <p className="label-line mt-5">{countLabel(visits)}</p>
        <p className="lede mt-2 max-w-[48rem]">{countSentences(visits).join(" ")}</p>
        <ol className="chart" style={{ "--sv-n": tally.shops } as CSSProperties}>
          <li className="row row-whole">
            <div className="row-name">
              <p className="step-line">
                <span className="name">The whole visit</span>
              </p>
              <p className="q small-print">{wholeQuestion(visits)}</p>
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
                  <span className="n">{row.n}</span>
                  <span className="name">{typo(row.step)}</span>
                </p>
                {row.question && <p className="q small-print">{row.question}</p>}
                {row.n === 1 && chosen && <p className="q small-print">{typo(chosen)}</p>}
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
          {chart.untried.length > 0 && (
            <li className="row row-untried">
              <div className="row-name">
                <p className="part-name">Not tried in this trial</p>
                {chart.untried.map((step) => (
                  <p className="step-line" key={step.n}>
                    <span className="n">{step.n}</span>
                    <span className="name">{typo(step.step)}</span>
                  </p>
                ))}
              </div>
              <Marks counts={[["not_tried", tally.shops]]} />
              <p className="counts small-print">
                <Tally
                  state="not_tried"
                  k={tally.shops}
                  words={
                    chart.untried.length === 2
                      ? "not tried, at either step"
                      : chart.untried.length > 2
                        ? "not tried, at any of these steps"
                        : "not tried"
                  }
                />
              </p>
            </li>
          )}
        </ol>
        <ul className="notes">
          {notesOf(visits).map((note) => (
            <li className="note" key={note.lead}>
              <span className="figure">{note.figure}</span>
              <p>
                <b>{note.lead}</b> {note.rest}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * What a shop gets if it pays. The frame shows the reader's own shop in the first row once they
 * have looked one up. The rival rows hold no marks at all, so an empty row cannot be read as a
 * result.
 */
export function Paid({ steps, looked }: { steps: readonly string[]; looked: Looked }) {
  return (
    <section className="paid band band-gold" id="shops" aria-labelledby="h-shops">
      <div className="wrap split">
        <h2 className="headline-row" id="h-shops">
          These results are free. A shop that pays gets two more things.
        </h2>
        <div>
          <ol className="gets">
            <li>
              <div>
                <h3>Its own results every day, beside three rivals.</h3>
                <p>
                  The shopper visits your shop and three rivals every day. You read the four records
                  side by side and see where a shopper gets further with a rival than with you.
                </p>
              </div>
              <div className="fig">
                <table className="frame">
                  <thead>
                    <tr>
                      <th scope="col" className="f-shop">
                        shop
                      </th>
                      {steps.map((step, i) => (
                        <th scope="col" key={step}>
                          <span aria-hidden="true">{i + 1}</span>
                          <span className="sr-only">
                            Step {i + 1}, {typo(step)}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="f-own">
                      {looked.kind === "visit" ? (
                        <>
                          <th scope="row">{looked.visit.shop}</th>
                          {looked.visit.steps.map((step) => (
                            <td key={step.n}>
                              <Mark state={step.state} />
                              <span className="sr-only">{STATE_WORDS[step.state]}</span>
                            </td>
                          ))}
                        </>
                      ) : (
                        <>
                          <th scope="row">
                            {looked.kind === "unvisited" ? looked.shop : "your shop"}
                          </th>
                          <td colSpan={steps.length}>
                            <span className="blank">
                              {looked.kind === "unvisited"
                                ? "no record on this page"
                                : "not looked up yet"}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                    {[1, 2, 3].map((k) => (
                      <tr key={k}>
                        <th scope="row">rival {k}</th>
                        <td colSpan={steps.length}>
                          <span className="blank">not yet chosen</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="small-print mt-3">{frameNote(looked)}</p>
              </div>
            </li>
            <li>
              <div>
                <h3>A warning when a step that worked stops working.</h3>
                <p>
                  If the shopper could read your price yesterday and cannot read it today, you are
                  told which step changed and why, in the same plain words as the records above.
                </p>
              </div>
            </li>
          </ol>
          <p className="mt-6">
            <a href="#read">Start by reading your own shop’s record.</a>
          </p>
        </div>
      </div>
    </section>
  );
}

/** What an agent would be told about the shop the reader last looked up, from that shop's record. */
export function Agents({
  visits,
  looked,
  shown,
}: {
  visits: readonly Visit[];
  looked: Looked;
  /** The record the page opened with, which stands in until the reader looks a shop up. */
  shown: Visit;
}) {
  const visit = looked.kind === "visit" ? looked.visit : looked.kind === "none" ? shown : null;
  const shop = looked.kind === "unvisited" ? looked.shop : visit!.shop;
  return (
    <section className="agents band band-ink" id="agents" aria-labelledby="h-agents">
      <div className="wrap split">
        <div>
          <h2 className="headline-row" id="h-agents">
            An agent can ask Legibility where our shopper stopped at a shop before it goes there
            itself.
          </h2>
          <p className="label-line mt-5">For people who build AI agents</p>
        </div>
        <div>
          <dl className="qa">
            <div>
              <dt>asked</dt>
              <dd>Where did your shopper stop at {shop}?</dd>
            </div>
            <div>
              <dt>answer</dt>
              <dd>
                {visit
                  ? typo(visit.answer)
                  : `This page holds no visit to ${shop}, so it has no answer to show for this shop.`}
              </dd>
            </div>
            {visit?.visitedAt && (
              <div>
                <dt>from</dt>
                <dd>
                  One visit to one product page, on {visitedWords(visit.visitedAt)}.
                  {visit.shopper && ` The shopper gave its name, ${agentName(visit.shopper)}.`}
                </dd>
              </div>
            )}
          </dl>
          <p className="small-print mt-4">{agentNote(looked, shown)}</p>
          <p className="small-print mt-4">{noPurchaseSentence(visits)}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * Who the shopper is, where the figures come from, what the page does not claim, and the ways on.
 * The last four links carry the names of the homepage's parts, so a link to one of them from
 * anywhere on the site lands beside the way there even when the page's scripts do not run.
 */
export function About({ visits }: { visits: readonly Visit[] }) {
  const name = shopperName(visits);
  return (
    <section className="about band" aria-label="About the shopper and the rest of Legibility">
      <div className="wrap split">
        <div>
          <p className="lede">
            Legibility sends an AI shopper to online shops, records where it could and could not get
            on with buying, and publishes the results free. The shopper gives its real name
            {name ? `, ${name},` : ","} obeys each shop’s rules and never disguises itself.
          </p>
          {visits.length > 0 && (
            <p className="small-print mt-4">
              {figuresSentence(visits)} This page makes no claim about any other shop or any other
              day.
            </p>
          )}
          <p className="ways">
            <Link to="/about/bot">About the shopper</Link>
            <Link to="/takedown">Ask for a shop to be left out</Link>
          </p>
        </div>
        <div>
          <h2>Legibility also checks homepages and reads products.</h2>
          <ul className="ways">
            <li>
              <Link to="/check" hash="check" id="check">
                Check a homepage
              </Link>
            </li>
            <li>
              <Link to="/check" hash="method" id="method">
                How a reading is judged
              </Link>
            </li>
            <li>
              <Link to="/check" hash="pricing" id="pricing">
                Product API plans
              </Link>
            </li>
            <li>
              <Link to="/check" hash="faq" id="faq">
                Questions
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
