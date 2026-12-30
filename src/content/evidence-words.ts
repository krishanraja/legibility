// One set of words for a comparison, used by the free check, the evidence pack and the sample.
import type { Match, Topic } from "@/lib/api/capture-compare";

export const TOPIC_WORDS: Record<Topic, string> = {
  price: "Price",
  item: "Item",
  stock: "Stock",
  returns: "Returns",
  shipping: "Delivery",
  checkout: "Checkout",
};

export const MATCH_WORDS: Record<Match, string> = {
  same: "Same",
  different: "Different",
  page_only: "Only on the page",
  data_only: "Only in the data",
  neither: "Not shown",
  unclear: "Compare by eye",
};

/** The one sentence a reader needs first. */
export function comparisonSummary(notes: { topic: Topic; match: Match }[]): string {
  const named = (match: Match) =>
    notes
      .filter((note) => note.match === match)
      .map((note) => TOPIC_WORDS[note.topic].toLowerCase())
      .join(", ")
      .replace(/, ([^,]*)$/, " and $1");
  if (named("different")) return `The page and its data disagree about: ${named("different")}.`;
  if (named("same")) return `The page and its data agree about: ${named("same")}.`;
  if (named("page_only"))
    return `The page shows this to a person, but its data does not give it to an agent: ${named("page_only")}.`;
  return "This page did not show enough in both views to compare them.";
}
