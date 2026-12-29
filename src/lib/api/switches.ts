// The parts with a switch of their own. Off unless the setting says "on", except for the parts
// already opened, which are on unless the setting says "off".
//
// Krish says yes to each one before it is turned on (docs-internal/shop-record.md). Sealing with
// the browser button works for Legibility's own accounts while its switch is off, so it can be
// tried in private.
const SWITCHES = {
  /** Any account may seal a page with the browser button. */
  seals: "LEGIBILITY_SEALS",
  /** The free sale answer, over REST and MCP, with no key. */
  saleAnswer: "LEGIBILITY_SALE_ANSWER",
  /** A sealed receipt with every product read. */
  readReceipts: "LEGIBILITY_READ_RECEIPTS",
  /** The public page where anybody looks up a past day, and the sealed pages sold there. */
  lookup: "LEGIBILITY_LOOKUP",
  /** Checking a deal between two companies' agents. It also needs LEGIBILITY_SIGNING_KEY. */
  deals: "LEGIBILITY_DEALS",
  /** The front page of shop tests, and the free answer about one shop over REST and MCP, with no key. */
  visits: "LEGIBILITY_VISITS",
  /** The front page reads the basket setting of any shop whose address is typed there. */
  basketCheck: "LEGIBILITY_BASKET_CHECK",
  /** The made-up shops where an AI agent practises. It also needs a key (src/practice/pass.server.ts). */
  practice: "LEGIBILITY_PRACTICE",
  /** Daily sealing of the starter shop set. Off until Krish says yes. */
  dailySeal: "LEGIBILITY_DAILY_SEAL",
  /** Public pages that name shops and show their sealed results. Lawyer's read still pending. */
  namedRecord: "LEGIBILITY_NAMED_RECORD",
  /** Self-serve $299 evidence subscription. Also needs STRIPE_EVIDENCE_PRICE_ID. */
  evidenceBilling: "LEGIBILITY_EVIDENCE_BILLING",
} as const;

/**
 * Opened to everybody, each with Krish's yes on the day: practice and visits on 27 December 2026,
 * and basketCheck on 28 December 2026.
 */
const OPENED: ReadonlySet<string> = new Set(["practice", "visits", "basketCheck"]);

/** Read when asked, never at start-up: the setting can change without a new build. */
export const isOn = (name: keyof typeof SWITCHES) => {
  const setting = process.env[SWITCHES[name]];
  return OPENED.has(name) ? setting !== "off" : setting === "on";
};
