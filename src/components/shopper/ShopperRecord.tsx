import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import {
  STATE_WORDS,
  agentName,
  assistantsOf,
  reasonOf,
  untestedSentence,
  cookieWords,
  groupsOf,
  listHeading,
  stepQuestion,
  triedSteps,
  typo,
  untriedSteps,
  verdictOf,
  visitedWords,
  type Visit,
  type VisitStep,
} from "@/lib/shopper-view";
import { STEP_WORDS, dayWords, listWords } from "@/lib/api/shop-visit";
import { Mark, OUTCOME_MARK, Pick } from "./ShopperMarks";

/** The width from which the record stands beside the controls and has room to spare. */
export const WIDE = "(min-width: 64rem)";

/** Which assistants the shop's basket setting covers, with every name in full for the web team. */
function KeptOut({ visit, page }: { visit: Visit; page: string | null }) {
  const assistants = assistantsOf(visit);
  return (
    <>
      {assistants.length > 0 && (
        <p className="why small-print">
          The request is addressed to {listWords(assistants)}, among others.
        </p>
      )}
      <details className="disclosure agents-out">
        <summary>
          Details for your web team
          <Plus aria-hidden />
        </summary>
        <p>
          The rule is in the shop’s robots.txt file{page ? ` and covers ${page}` : ""}. It applies
          to {listWords(visit.keptOut)}.
        </p>
      </details>
    </>
  );
}

function CheckedStep({
  step,
  visit,
  first,
  last,
}: {
  step: VisitStep;
  visit: Visit;
  first: boolean;
  last: boolean;
}) {
  const stopsHere = step.state === "shut";
  const reason = reasonOf(step.why);
  return (
    <li
      className={`step s-${step.state}${first ? " no-up" : ""}${last || stopsHere ? " no-down" : ""}`}
    >
      <span className="rail" aria-hidden="true">
        <Mark state={step.state} />
      </span>
      <div className="step-body">
        <p className="step-line">
          <span className="name">{stepQuestion(step.step)}</span>
          <span className="state">{STATE_WORDS[step.state]}</span>
        </p>
        <p className="why small-print">{reason.text}</p>
        {stopsHere && step.step === STEP_WORDS.basket_rules && visit.keptOut.length > 0 && (
          <KeptOut visit={visit} page={reason.page} />
        )}
      </div>
    </li>
  );
}

/**
 * One shop's result: the answer in a sentence, then each check as a question with its answer and
 * the reason, then the checks we did not make, then the details of the test.
 */
export function RecordSheet({ visit }: { visit: Visit }) {
  const said = verdictOf(visit);
  const tried = triedSteps(visit);
  const untried = untriedSteps(visit);
  const cookie = cookieWords(visit);
  return (
    <article className="sheet" aria-label={`Result for ${visit.shop}`}>
      <header className="verdict">
        <p className="v-shop">{visit.shop}</p>
        {(visit.product || visit.visitedAt) && (
          <p className="v-meta small-print">
            {visit.product && <span>Product tested: {typo(visit.product)}</span>}
            {visit.visitedAt && <span>Tested on {dayWords(visit.visitedAt.slice(0, 10))}</span>}
          </p>
        )}
        <h2 className="v-head" id="verdict-head" tabIndex={-1}>
          {said.headline}
        </h2>
        {said.sub.map((sentence) => (
          <p className="v-sub" key={sentence}>
            {sentence}
          </p>
        ))}
      </header>

      {tried.length > 0 && (
        <section className="part part-checked" aria-labelledby="part-checked">
          <div className="part-head">
            <h3 className="part-name" id="part-checked">
              What our test shopper could do
            </h3>
          </div>
          <ol className="steps">
            {tried.map((step, i) => (
              <CheckedStep
                key={step.n}
                step={step}
                visit={visit}
                first={i === 0}
                last={i === tried.length - 1}
              />
            ))}
          </ol>
        </section>
      )}

      {untried.length > 0 && tried.length > 0 && (
        <p className="part untried small-print">{untestedSentence(untried)}</p>
      )}

      <details className="disclosure about">
        <summary>
          More about this test
          <Plus aria-hidden />
        </summary>
        <dl className="kv small-print">
          {visit.page && /^https?:\/\//.test(visit.page) && (
            <div>
              <dt>Product page</dt>
              <dd>
                <a href={visit.page} rel="noopener noreferrer nofollow">
                  {visit.page}
                </a>
              </dd>
            </div>
          )}
          {visit.visitedAt && (
            <div>
              <dt>Time</dt>
              <dd>{visitedWords(visit.visitedAt)}</dd>
            </div>
          )}
          {visit.shopper && (
            <div>
              <dt>Test shopper</dt>
              <dd>A computer program that told the shop its name, {agentName(visit.shopper)}.</dd>
            </div>
          )}
          {cookie && (
            <div>
              <dt>Cookie message</dt>
              <dd>{cookie}</dd>
            </div>
          )}
          <div>
            <dt>Share</dt>
            <dd>
              <a href={`#shop=${encodeURIComponent(visit.shop)}`}>Link to this result</a>
            </dd>
          </div>
          <div>
            <dt>Your shop?</dt>
            <dd>
              <Link to="/takedown">Ask us to remove this result</Link>
            </dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

/** What stands over the list of every shop: the list asked for, or why a typed shop has no result. */
export type ListHead =
  | { kind: "all" }
  | { kind: "missing"; shop: string }
  | { kind: "odd"; typed: string };

/** Every shop on the page, grouped by how its test went, each one a control that opens its result. */
export function ShopList({
  visits,
  head,
  example,
  onPick,
}: {
  visits: readonly Visit[];
  head: ListHead;
  /** A shop from the visits, to show what an address looks like. */
  example: string;
  onPick: (visit: Visit, from: HTMLElement) => void;
}) {
  const n = visits.length;
  const shops = `${n} ${n === 1 ? "shop" : "shops"}`;
  return (
    <article className="sheet sheet-index" aria-label={`Results for ${shops}`}>
      <header className="verdict">
        {head.kind === "missing" && (
          <>
            <p className="v-shop">{head.shop}</p>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              We do not have a result to show for this shop.
            </h2>
            <p className="v-sub">
              So far we show results for {shops}, listed below. We cannot test a shop on request
              yet. You can still <a href="#own-shop">check your own basket setting</a>, or{" "}
              <Link to="/check" hash="check">
                run our free check of your homepage
              </Link>
              .
            </p>
          </>
        )}
        {head.kind === "odd" && (
          <>
            <p className="v-shop">{head.typed}</p>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              We could not find that shop in our list.
            </h2>
            <p className="v-sub">
              Please type the shop’s web address, for example {example}, or pick a shop below.
            </p>
          </>
        )}
        {head.kind === "all" && (
          <>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              {listHeading(visits)}
            </h2>
            <p className="v-sub">Pick a shop to see its result.</p>
          </>
        )}
      </header>
      {groupsOf(visits).map((group) => (
        <section className="outcome" key={group.key} aria-label={group.title}>
          <h3 className="outcome-head">
            <Mark state={OUTCOME_MARK[group.outcome]} />
            <span>{group.title}</span>
            <span className="outcome-n">
              {group.visits.length}
              <span className="sr-only"> {group.visits.length === 1 ? "shop" : "shops"}</span>
            </span>
          </h3>
          <ul className="index">
            {group.visits.map((visit) => (
              <li key={visit.shop}>
                <Pick visit={visit} words={group.outcome === "unclear"} onPick={onPick} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
