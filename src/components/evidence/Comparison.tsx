import { comparisonSummary, MATCH_WORDS, TOPIC_WORDS } from "@/content/evidence-words";
import type { DisputeNote } from "@/lib/api/capture-compare";

/** What a person could read beside what an agent could take, one row for each topic. */
export function Comparison({ notes }: { notes: DisputeNote[] }) {
  const shown = notes.filter((note) => note.match !== "neither");
  return (
    <div>
      <p className="lede max-w-[34em] font-[650]">{comparisonSummary(notes)}</p>
      <div role="table" aria-label="The page and its data, compared" className="comparison mt-8">
        <div role="row" className="comparison-head">
          <span role="columnheader">Topic</span>
          <span role="columnheader">A person could read</span>
          <span role="columnheader">An agent could take</span>
          <span role="columnheader">Result</span>
        </div>
        {shown.map((note) => (
          <div role="row" key={note.topic} data-match={note.match}>
            <span role="rowheader" className="font-[650]">
              {TOPIC_WORDS[note.topic]}
            </span>
            <span role="cell" data-label="A person could read">
              {note.seen ?? "Not shown"}
            </span>
            <span role="cell" data-label="An agent could take">
              {note.agent ?? "Not given"}
            </span>
            <span role="cell" className="comparison-result">
              {MATCH_WORDS[note.match]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
