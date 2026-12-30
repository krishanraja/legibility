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

const DOLLARS = new Set(["USD", "CAD", "AUD", "NZD", "SGD", "HKD"]);
const SYMBOLS: Record<string, (code: string) => boolean> = {
  "£": (code) => code === "GBP",
  "€": (code) => code === "EUR",
  $: (code) => DOLLARS.has(code),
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
  const [shown] = amounts(seen);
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

const compareItem: Compare = (seen, agent) =>
  plain(seen) === plain(agent) || itemName(seen) === itemName(agent) ? "same" : "different";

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

const daysIn = (text: string) => /(\d+)[\s-]*days?/i.exec(text)?.[1];

const compareReturns: Compare = (seen, agent) => {
  const [shown, given] = [daysIn(seen), daysIn(agent)];
  if (!shown || !given) return "unclear";
  return Number(shown) === Number(given) ? "same" : "different";
};

// Delivery charges depend on the basket, the place and the speed, so two texts cannot settle it.
const cannotSettle: Compare = () => "unclear";

function note(topic: Topic, seen: string | null, agent: string | null, compare: Compare) {
  const match =
    seen && agent ? compare(seen, agent) : seen ? "page_only" : agent ? "data_only" : "neither";
  return { topic, seen, agent, match, same: match === "same" } satisfies DisputeNote;
}

function entryOf(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = [JSON.parse(raw)].flat()[0];
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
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
  const policy = entryOf(raw);
  if (!policy) return short(raw);
  if (/NotPermitted/i.test(String(policy.returnPolicyCategory))) return "Returns not accepted";
  const days = amount(policy.merchantReturnDays);
  return days === null ? "A returns policy with no number of days" : `Returns within ${days} days`;
}

function shippingWords(raw: string): string {
  const details = entryOf(raw);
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
