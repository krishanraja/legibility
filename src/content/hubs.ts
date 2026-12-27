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
    "Connect an agent over MCP, interpret product confidence scores and see how optional x402 payments work on Base Sepolia, a test network.",
};

export const WHY_HUB = {
  eyebrow: "The homepage check",
  heading: "What does my result mean?",
  intro:
    "Choose your result to see what happened, what it means and what to do next. This list only has the results where something was missing or went wrong. If your check found everything, you can skip this page.",
  scope:
    "The first six results come from the homepage check. The last two are only for developers whose software looks up products with our service.",
};
