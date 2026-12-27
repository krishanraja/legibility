// What a deal's terms leave open, found before anything is delivered.
//
// Most arguments about a bill are arguments about something the terms never said. Each point here
// is a question deal-match.ts could not answer afterwards, or would have to answer "cannot tell".
import type { Terms } from "./deal-match";

export type OpenPoint = { line: string; point: string; say: string };

const POINTS: [point: string, open: (terms: Terms) => boolean, say: (terms: Terms) => string][] = [
  [
    "price",
    ({ rate }) => rate === null,
    () => "The price is not in the terms. After the deal, only the seller's report would say it.",
  ],
  [
    "deciding_count",
    ({ decides }) => decides === null,
    ({ counter }) =>
      `The terms name ${counter} as the counter. They do not say whether that count will be in the seller's report or the buyer's.`,
  ],
  [
    "only_the_seller",
    ({ decides, counter }) => decides === "seller" && counter === null,
    () => "The terms name no counter, so the seller's own count decides its own bill.",
  ],
  [
    "tolerance",
    ({ tolerancePercent, counter }) => tolerancePercent === null && counter !== null,
    () => "The terms do not say how far apart the two counts may be before it is a dispute.",
  ],
  [
    "window_close",
    ({ window, windowClosesAt }) => window !== null && windowClosesAt === null,
    ({ window }) => `The count settles for "${window}", and the terms do not say when that ends.`,
  ],
  [
    "deadline",
    ({ deadlineHours, counter }) => deadlineHours === null && counter !== null,
    () => "The deciding count has no deadline, so the bill can wait for it without limit.",
  ],
  [
    "remedies",
    ({ remedies }) => remedies.length === 0,
    () => "The terms do not say what happens when the counts are too far apart.",
  ],
];

/** Every point the terms leave open, line by line, in the order somebody would settle them. */
export const openPoints = (terms: Terms[]): OpenPoint[] =>
  terms.flatMap((line) =>
    POINTS.filter(([, open]) => open(line)).map(([point, , say]) => ({
      line: line.line,
      point,
      say: say(line),
    })),
  );
