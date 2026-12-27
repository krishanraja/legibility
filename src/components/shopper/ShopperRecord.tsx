import { useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import {
  STATE_WORDS,
  agentName,
  cookieWords,
  groupsOf,
  listHeading,
  triedSteps,
  typo,
  untriedSteps,
  verdictOf,
  verdictText,
  visitedWords,
  type Visit,
  type VisitStep,
} from "@/lib/shopper-view";
import { STEP_WORDS } from "@/lib/api/shop-visit";
import { Mark, Pick, Strip } from "./ShopperMarks";

/** The width from which the record stands beside the controls and has room to spare. */
export const WIDE = "(min-width: 64rem)";

/** The named agents a shop's rules keep out, folded away on a narrow screen and open on a wide one. */
function KeptOut({ names }: { names: string[] }) {
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Decided after the page has loaded, so the server and the browser draw the same thing first.
    if (fold.current && window.matchMedia(WIDE).matches) fold.current.open = true;
  }, []);
  return (
    <details className="disclosure agents-out" ref={fold}>
      <summary>
        {names.length} named agents are kept out
        <Plus aria-hidden />
      </summary>
      <p>{names.join(", ")}</p>
    </details>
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
  return (
    <li
      className={`step s-${step.state}${first ? " no-up" : ""}${last || stopsHere ? " no-down" : ""}`}
    >
      <span className="rail" aria-hidden="true">
        <Mark state={step.state} />
      </span>
      <div className="step-body">
        <p className="step-line">
          <span className="n">{step.n}</span>
          <span className="name">{typo(step.step)}</span>
          <span className="state">{STATE_WORDS[step.state]}</span>
        </p>
        <p className="why small-print">{typo(step.why)}</p>
        {stopsHere && step.step === STEP_WORDS.basket_rules && visit.keptOut.length > 0 && (
          <KeptOut names={visit.keptOut} />
        )}
      </div>
    </li>
  );
}

/**
 * One visit, line by line: the result, then the steps the shopper checked with the reason it
 * recorded at each, then the steps it left untried, then where and as whom it went.
 */
export function RecordSheet({ visit }: { visit: Visit }) {
  const said = verdictOf(visit);
  const tried = triedSteps(visit);
  const untried = untriedSteps(visit);
  const oneReason = untried.every((s) => s.why === untried[0]?.why);
  const cookie = cookieWords(visit);
  return (
    <article className="sheet" aria-label={`Record of the visit to ${visit.shop}`}>
      <header className="verdict">
        <p className="v-shop">
          <span className="v-name">{visit.shop}</span>
          <Strip visit={visit} />
        </p>
        {(visit.product || visit.visitedAt) && (
          <p className="v-meta small-print">
            {visit.product && <span>{typo(visit.product)}</span>}
            {visit.visitedAt && <span>Visited {visitedWords(visit.visitedAt)}</span>}
          </p>
        )}
        <h2 className="v-head" id="verdict-head" tabIndex={-1}>
          {verdictText(visit)}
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
              Checked in this trial
            </h3>
            <p className="key small-print" aria-hidden="true">
              <span>
                <Mark state="open" />
                open
              </span>
              <span>
                <Mark state="unclear" />
                unclear
              </span>
              <span>
                <Mark state="shut" />
                shut
              </span>
            </p>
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

      {untried.length > 0 && (
        <section className="part part-untried" aria-labelledby="part-untried">
          <div className="part-head">
            <h3 className="part-name" id="part-untried">
              Not tried in this trial
            </h3>
          </div>
          <ol className="untried">
            {untried.map((step) => (
              <li key={step.n}>
                <Mark state="not_tried" />
                <span className="n">{step.n}</span>
                <span className="name">{typo(step.step)}</span>
                {!oneReason && <span className="why small-print">{typo(step.why)}</span>}
              </li>
            ))}
          </ol>
          {oneReason && <p className="untried-why small-print">{typo(untried[0]!.why)}</p>}
        </section>
      )}

      <details className="disclosure about">
        <summary>
          About this visit
          <Plus aria-hidden />
        </summary>
        <dl className="kv small-print">
          {visit.page && /^https?:\/\//.test(visit.page) && (
            <div>
              <dt>page</dt>
              <dd>
                <a href={visit.page} rel="noopener noreferrer nofollow">
                  {visit.page}
                </a>
              </dd>
            </div>
          )}
          {visit.shopper && (
            <div>
              <dt>shopper</dt>
              <dd>{agentName(visit.shopper)}, its real name</dd>
            </div>
          )}
          {cookie && (
            <div>
              <dt>cookie box</dt>
              <dd>{cookie}</dd>
            </div>
          )}
          <div>
            <dt>link</dt>
            <dd>
              <a href={`#shop=${encodeURIComponent(visit.shop)}`}>a link that opens this record</a>
            </dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

/** What stands over the list of every shop: the list asked for, or why a typed shop has no record. */
export type ListHead =
  | { kind: "all" }
  | { kind: "missing"; shop: string }
  | { kind: "odd"; typed: string };

/** Every shop on the page, grouped by how its visit went, each one a control that opens its record. */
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
    <article className="sheet sheet-index" aria-label={`The ${shops} in the trial`}>
      <header className="verdict">
        {head.kind === "missing" && (
          <>
            <p className="v-shop">
              <span className="v-name">{head.shop}</span>
            </p>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              There is no record for this shop here.
            </h2>
            <p className="v-sub">
              This page holds results for the {shops} in the trial. Visits on request are not open
              yet.
            </p>
          </>
        )}
        {head.kind === "odd" && (
          <>
            <p className="v-shop">
              <span className="v-name">{head.typed}</span>
            </p>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              No shop of that name is among the {n} in the trial.
            </h2>
            <p className="v-sub">
              Type the shop’s web address, for example {example}, or pick one of the {shops} below.
            </p>
          </>
        )}
        {head.kind === "all" && (
          <>
            <h2 className="v-head" id="verdict-head" tabIndex={-1}>
              {listHeading(visits)}
            </h2>
            <p className="v-sub">
              Pick a shop to read its record. The marks beside each name are its steps, in order.
            </p>
          </>
        )}
      </header>
      {groupsOf(visits).map((group) => (
        <section className="outcome" key={group.key} aria-label={group.title}>
          <h3 className="outcome-head">
            <Mark
              state={
                group.outcome === "stopped" ? "shut" : group.outcome === "open" ? "open" : "unclear"
              }
            />
            <span>{group.title}</span>
            <span className="outcome-n">
              {group.visits.length}
              <span className="sr-only"> {group.visits.length === 1 ? "shop" : "shops"}</span>
            </span>
          </h3>
          {group.note && <p className="outcome-note small-print">{group.note}</p>}
          <ul className="index">
            {group.visits.map((visit) => (
              <li key={visit.shop}>
                <Pick visit={visit} onPick={onPick} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
