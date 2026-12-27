// The parts not open to everybody yet, each with its own switch. Off unless the setting says "on".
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
  /** The free answer on where our own AI shopper stopped at a shop, over REST and MCP, with no key. */
  visits: "LEGIBILITY_VISITS",
  /** The made-up shops where an AI agent practises. It also needs LEGIBILITY_PRACTICE_KEY. */
  practice: "LEGIBILITY_PRACTICE",
} as const;

/** Read when asked, never at start-up: the setting can change without a new build. */
export const isOn = (name: keyof typeof SWITCHES) => process.env[SWITCHES[name]] === "on";
