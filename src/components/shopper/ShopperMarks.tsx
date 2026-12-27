import { Fragment } from "react";
import { briefOf, type StepState, type Visit } from "@/lib/shopper-view";

/**
 * The four states of a step as square marks: a solid square for open, an outline for unclear, a
 * gold square with a bar across it for shut, a small square for not tried. A mark never stands
 * alone: the state is always given in words beside it, or in the name of the control that holds it.
 */
export function Mark({ state }: { state: StepState }) {
  return <i className={`mk mk-${state}`} aria-hidden="true" />;
}

/** One visit as a row of marks, a step each, with a gap before the steps left untried. */
export function Strip({ visit }: { visit: Visit }) {
  let lastTried = -1;
  visit.steps.forEach((s, i) => {
    if (s.state !== "not_tried") lastTried = i;
  });
  return (
    <span className="strip" aria-hidden="true">
      {visit.steps.map((s, i) => (
        <Fragment key={s.n}>
          {i > 0 && i === lastTried + 1 && <i className="sep" />}
          <i className={`mk mk-${s.state}`} />
        </Fragment>
      ))}
    </span>
  );
}

/** A shop the reader can pick to read its record. Its marks are its result, beside its name. */
export function Pick({
  visit,
  pressed,
  words = false,
  onPick,
}: {
  visit: Visit;
  /** Given for the records the page opens with, where one of them is the record on show. */
  pressed?: boolean;
  /** Whether the result is also written out under the name. */
  words?: boolean;
  onPick: (visit: Visit, from: HTMLElement) => void;
}) {
  const brief = briefOf(visit);
  return (
    <button
      type="button"
      className="pick"
      aria-pressed={pressed}
      aria-label={`${visit.shop}: ${brief}`}
      onClick={(e) => onPick(visit, e.currentTarget)}
    >
      <span className="pick-name">{visit.shop}</span>
      <Strip visit={visit} />
      {words && (
        <>
          {" "}
          <span className="pick-words">{brief}</span>
        </>
      )}
    </button>
  );
}
