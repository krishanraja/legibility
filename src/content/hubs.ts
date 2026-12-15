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
    "Direct answers to the questions developers and agents ask about MCP servers, paying per call in USDC with x402, and reading typed product data with a calibrated confidence.",
};

export const WHY_HUB = {
  eyebrow: "The closed set",
  heading: "Unreadable is not one problem.",
  intro:
    "When a machine cannot read a page, the reason matters more than the verdict. A site that refuses crawlers made a decision. A site that renders only in JavaScript did not. A site with clean HTML and no markup is one afternoon away from being fixed. Those are different problems with different costs, so they are recorded separately.",
  closedSet:
    "This is the whole list. There is no ninth reason and no free-text judgement of your site anywhere in this product.",
  outro:
    "To find out which of these applies to your own site, the check on the front page reads one page and returns one of exactly these eight answers.",
};
