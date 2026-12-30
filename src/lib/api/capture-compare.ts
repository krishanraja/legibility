// Does the page's own data say the same thing as the words a person can read?
// Two views are compared by what they mean, so "£60.00" and "60 GBP" agree. When the two
// cannot be compared fairly the answer is "unclear", never a guess in either direction.
import type { AgentFacts, SeenFacts } from "./capture-facts";
import { amount } from "./product-markup";

export const TOPICS = ["price", "item", "stock", "returns", "shipping", "checkout"] as const;
export type Topic = (typeof TOPICS)[number];

export type Match = "same" | "different" | "page_only" | "data_only" | "neither" | "unclear";

export type DisputeNote = {
  topic: Topic;
  seen: string | null;
  agent: string | null;
  match: Match;
  /** True only when both views were shown and agree. */
  same: boolean;
};

type Compare = (seen: string, agent: string) => Match;

// More than twenty currencies are written with "$", so only these two rule it out.
const NOT_DOLLARS = new Set(["GBP", "EUR"]);
const SYMBOLS: Record<string, (code: string) => boolean> = {
  "£": (code) => code === "GBP",
  "€": (code) => code === "EUR",
  $: (code) => !NOT_DOLLARS.has(code),
};

/** Every amount in a short price text, such as "£1,299.00" or "60 to 80 GBP". */
function amounts(text: string): number[] {
  return [...text.replace(/\s+(?=[.,])/g, "").matchAll(/\d[\d.,]*/g)]
    .map((match) => amount(match[0].replace(/[.,]$/, "")))
    .filter((value) => value !== null);
}

function currencyAgrees(seen: string, agent: string): boolean {
  const code = /\b[A-Z]{3}\b/.exec(agent)?.[0];
  if (!code) return true;
  const written = /\b(?:USD|GBP|EUR)\b/i.exec(seen)?.[0].toUpperCase();
  if (written) return written === code;
  const symbol = Object.keys(SYMBOLS).find((mark) => seen.includes(mark));
  return !symbol || (SYMBOLS[symbol] as (code: string) => boolean)(code);
}

const comparePrice: Compare = (seen, agent) => {
  // On a page, "1.299 €" is one thousand two hundred and ninety-nine.
  const [shown] = amounts(
    seen.replace(/(?<![\d.,])\d{1,3}(?:\.\d{3})+(?![\d.,])/, (figure) =>
      figure.replaceAll(".", ""),
    ),
  );
  const offered = amounts(agent);
  if (shown === undefined || !offered.length) return "unclear";
  if (!currencyAgrees(seen, agent)) return "different";
  if (offered.some((price) => Math.abs(price - shown) < 0.005)) return "same";
  // A range covers several sizes or colours. A price inside it may be one of them.
  return shown > Math.min(...offered) && shown < Math.max(...offered) ? "unclear" : "different";
};

const plain = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Shops often write "Brass lamp | Shop name". The first part is the item. */
const itemName = (text: string) => plain(text.split(/\s+[|·•–:-]\s+/)[0] as string);

const compareItem: Compare = (seen, agent) => {
  if (plain(seen) === plain(agent) || itemName(seen) === itemName(agent)) return "same";
  const [fewer, more] = [seen, agent]
    .map((name) => new Set(itemName(name).split(" ")))
    .sort((a, b) => a.size - b.size) as [Set<string>, Set<string>];
  // "Brass lamp" and "Acme brass lamp 40W" may be one item or two, such as a lamp and its shade.
  return [...fewer].every((word) => more.has(word)) ? "unclear" : "different";
};

function stockState(text: string): string | null {
  const words = plain(text).replaceAll(" ", "");
  if (/preorder|presale/.test(words)) return "preorder";
  if (/backorder/.test(words)) return "backorder";
  if (/outofstock|soldout|unavailable|notavailable|discontinued/.test(words)) return "out";
  if (/instock|limitedavailability|onlineonly|availablenow/.test(words)) return "in";
  return null;
}

const compareStock: Compare = (seen, agent) => {
  const shown = stockState(seen);
  const [given, ...others] = new Set(agent.split(", ").map(stockState));
  // Some sizes in stock and some not cannot be settled by one phrase on the page.
  if (!shown || !given || others.length) return "unclear";
  return shown === given ? "same" : "different";
};

const daysIn = (text: string) =>
  [...text.matchAll(/(\d+)[\s-]*days?/gi)].map((match) => Number(match[1]));
const REFUSED = "Returns not accepted";
/** "Refunds are paid within 5 days" is about the money, not about how long a buyer has. */
const PAYING_BACK = /\brefund(?:s|ed)?\b[^.!?]*\b(?:paid|issued|process\w*|take|takes|made)\b/i;

const compareReturns: Compare = (seen, agent) => {
  const shown = daysIn(seen);
  if (shown.length !== 1 || PAYING_BACK.test(seen)) return "unclear";
  if (agent === REFUSED) return "different";
  const given = daysIn(agent);
  if (!given.length) return "unclear";
  if (!given.includes(shown[0] as number)) return "different";
  // Another country can have another period, and the page's words do not say whose this is.
  return given.length === 1 ? "same" : "unclear";
};

// Delivery charges depend on the basket, the place and the speed, so two texts cannot settle it.
const cannotSettle: Compare = () => "unclear";

function note(topic: Topic, seen: string | null, agent: string | null, compare: Compare) {
  const match =
    seen && agent ? compare(seen, agent) : seen ? "page_only" : agent ? "data_only" : "neither";
  return { topic, seen, agent, match, same: match === "same" } satisfies DisputeNote;
}

function entriesOf(raw: string): Record<string, unknown>[] {
  try {
    return [JSON.parse(raw)].flat().filter((value) => typeof value === "object" && value !== null);
  } catch {
    return [];
  }
}

const short = (raw: string) => (raw.length > 160 ? `${raw.slice(0, 160)}…` : raw);

/** "https://schema.org/InStock" reads as "In stock". */
function stockWords(raw: string): string {
  const name = raw.replace(/https?:\/\/schema\.org\//gi, "");
  const spaced = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function returnsWords(raw: string): string {
  const policies = entriesOf(raw);
  if (!policies.length) return short(raw);
  if (policies.every((policy) => /NotPermitted/i.test(String(policy.returnPolicyCategory))))
    return REFUSED;
  const days = new Set(policies.map((policy) => amount(policy.merchantReturnDays)));
  days.delete(null);
  return days.size
    ? `Returns within ${[...days].map((count) => `${count} days`).join(" or ")}`
    : "A returns policy with no number of days";
}

function shippingWords(raw: string): string {
  const [details] = entriesOf(raw);
  if (!details) return short(raw);
  const rate = [details.shippingRate].flat()[0] as { value?: unknown; currency?: unknown } | null;
  const cost = amount(rate?.value);
  if (cost === null) return "Delivery details with no charge given";
  if (cost === 0) return "Free delivery";
  return `Delivery ${cost}${typeof rate?.currency === "string" ? ` ${rate.currency}` : ""}`;
}

const via = (raw: string | null, words: (raw: string) => string) => (raw ? words(raw) : null);

/** One row for each thing a dispute can turn on, in the order a reader needs them. */
export function disputeNotes(seen: SeenFacts, agent: AgentFacts): DisputeNote[] {
  const price = via(agent.price, (raw) => (agent.currency ? `${raw} ${agent.currency}` : raw));
  return [
    note("price", seen.price, price, comparePrice),
    note("item", seen.title, agent.title, compareItem),
    note("stock", seen.stock, via(agent.stock, stockWords), compareStock),
    note("returns", seen.returns, via(agent.returns, returnsWords), compareReturns),
    note("shipping", seen.shipping, via(agent.shipping, shippingWords), cannotSettle),
    note("checkout", seen.checkout, agent.checkout, cannotSettle),
  ];
}
