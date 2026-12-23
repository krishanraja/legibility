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
  eyebrow: "Field guide",
  heading: "What stopped the read?",
  intro:
    "A crawler can miss a product for several reasons. Check what it received before asking anyone to change the site.",
  scope:
    "Six findings explain a homepage check that didn’t find usable markup or couldn’t finish. Two more guides cover individual product lookups.",
};
