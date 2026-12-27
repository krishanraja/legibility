import { briefOf, outcomeOf, type Outcome, type StepState, type Visit } from "@/lib/shopper-view";

/**
 * The four answers as square marks: a solid square for yes, an outline for not sure, a gold square
 * with a bar across it for no, a small square for not tested. A mark never stands alone: the
 * answer is always given in words beside it.
 */
export function Mark({ state }: { state: StepState }) {
  return <i className={`mk mk-${state}`} aria-hidden="true" />;
}

/** The mark for how a whole test went. */
export const OUTCOME_MARK: Readonly<Record<Outcome, StepState>> = {
  stopped: "shut",
  unclear: "unclear",
  open: "open",
};

/** A shop the reader can pick to see its result, with the result in a few words under its name. */
export function Pick({
  visit,
  pressed,
  words = true,
  onPick,
}: {
  visit: Visit;
  /** Given for the results the page opens with, where one of them is on show. */
  pressed?: boolean;
  /** Left out in a list whose heading already says it. */
  words?: boolean;
  onPick: (visit: Visit, from: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className="pick"
      aria-pressed={pressed}
      onClick={(e) => onPick(visit, e.currentTarget)}
    >
      <span className="pick-name">{visit.shop}</span>
      {words && (
        <span className="pick-words">
          <Mark state={OUTCOME_MARK[outcomeOf(visit)]} /> {briefOf(visit)}
        </span>
      )}
    </button>
  );
}
