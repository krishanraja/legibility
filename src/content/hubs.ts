/**
 * The visible words of the two hub pages, /answers and /why, held once.
 *
 * The pages render these strings and the Markdown copies at /answers.md and /why.md are built
 * from the same strings, so the two cannot say different things. scripts/check-geo.ts scans
 * this file for the banned register like every other public page.
 */

export const ANSWERS_HUB = {
  eyebrow: "Answers",
  heading: "Straight answers for agent builders.",
  description:
    "Connect an agent over MCP, read product data and interpret confidence scores. One answer explains pay per call over x402, which we have parked.",
};

export const WHY_HUB = {
  eyebrow: "The weekly homepage results",
  heading: "What does a result mean?",
  intro:
    "Every week we test 20 well-known homepages. Choose a result to see what happened, what it means and what to do next. This list only has the results where something was missing or went wrong.",
  scope:
    "The first six results come from that weekly test, and from homepage checks people saved with us before. The last two are only for developers whose software looks up products with our service.",
};
