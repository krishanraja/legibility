// What a person can read on a page, and what an agent can take from the page's own data.
// Scripts are not run. A fact that is not in the HTML we received is left empty, never guessed.
import { Parser } from "htmlparser2";
import { disputeNotes, type DisputeNote } from "./capture-compare";
import { mainProducts, offersOf, pricesOf } from "./product-markup";

export type SeenFacts = {
  title: string | null;
  price: string | null;
  stock: string | null;
  shipping: string | null;
  returns: string | null;
  checkout: string | null;
};

export type AgentFacts = SeenFacts & {
  currency: string | null;
  availability: string | null;
};

export type CaptureFacts = {
  seen: SeenFacts;
  agent: AgentFacts;
  disputes: DisputeNote[];
};

const emptySeen = (): SeenFacts => ({
  title: null,
  price: null,
  stock: null,
  shipping: null,
  returns: null,
  checkout: null,
});

const clip = (text: string, most: number) => {
  const trimmed = text.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, most) : null;
};

const NUMBER = String.raw`\d{1,3}(?:[.,]\d{3})+(?:\s?[.,]\d{1,2})?|\d+(?:\s?[.,]\d{1,2})?`;
const PRICE = new RegExp(
  String.raw`(?:£|\$|€|\b(?:USD|GBP|EUR))\s?(?:${NUMBER})(?!\d)|(?<![\d.,])(?:${NUMBER})\s?(?:£|€|(?:USD|GBP|EUR)\b)`,
  "gi",
);
// "Was £80", "free delivery over £40" and "save £10" are not what the item costs now.
const NOT_THE_PRICE =
  /\b(?:was|were|rrp|msrp|before|originally|previously|save|over|above|spend|orders? of|up to|worth|compare at(?: price)?|list price|old price)[\s:]*$/i;
const REGULAR = /\bregular price[\s:]*$/i;
const SALE = /\b(?:sale price|now)[\s:]*$/i;
const STOCK =
  /\b(?:in stock|out of stock|sold out|(?:currently |temporarily )?unavailable|not available|available now|pre-?order|back-?order)\b/i;
const SHIPPING =
  /\b(?:free (?:shipping|delivery)|ships? in|delivery in|standard delivery)[^.!?]{0,80}/i;
const RETURNS = /\b(?:returns?|refunds?)[^.!?]{0,100}/i;
const CHECKOUT = /\b(?:checkout|place order|pay now|order total)[^.!?]{0,80}/i;

const UNSEEN = new Set(["script", "style", "noscript", "template", "title"]);

/** Visible words in page order. `heading` is the main heading, and `after` is what follows it. */
function readWords(html: string): { all: string; heading: string | null; after: string } {
  let skip = 0;
  let inHeading = false;
  let past = false;
  const all: string[] = [];
  const heading: string[] = [];
  const after: string[] = [];
  const parser = new Parser({
    onopentag(name) {
      if (UNSEEN.has(name)) skip++;
      if (name === "h1" && !past) inHeading = true;
    },
    onclosetag(name) {
      if (UNSEEN.has(name) && skip) skip--;
      if (name === "h1" && inHeading) {
        inHeading = false;
        // An empty heading, such as one around a logo, says nothing about the item.
        past = heading.join("").trim() !== "";
      }
    },
    ontext(text) {
      if (skip) return;
      all.push(text);
      if (inHeading) heading.push(text);
      if (past) after.push(text);
    },
  });
  parser.write(html);
  parser.end();
  const join = (parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();
  return { all: join(all), heading: past ? join(heading) : null, after: join(after) };
}

/** Visible words, with scripts, styles and the browser tab's title left out. */
export function visibleText(html: string): string {
  return readWords(html).all;
}

/** The first price that is not an earlier price, a saving or a delivery threshold. */
function priceIn(text: string): string | null {
  const before = (at: number) => text.slice(Math.max(0, at - 24), at);
  const found = [...text.matchAll(PRICE)].filter((m) => !NOT_THE_PRICE.test(before(m.index)));
  const [price, next] = found;
  if (!price) return null;
  // Many shop themes print "Regular price £80 Sale price £60" for a reduced item.
  const reduced =
    next &&
    REGULAR.test(before(price.index)) &&
    SALE.test(before(next.index)) &&
    next.index - price.index < 60;
  return clip((reduced ? next : price)[0].replace(/\s+(?=[.,])/, ""), 160);
}

function first(text: string, pattern: RegExp): string | null {
  const match = pattern.exec(text);
  return match ? clip(match[0], 160) : null;
}

function meta(html: string, names: string[]): string | null {
  for (const name of names) {
    const found = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']`,
      "i",
    ).exec(html);
    if (found?.[1]) return clip(found[1], 200);
    const flipped = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`,
      "i",
    ).exec(html);
    if (flipped?.[1]) return clip(flipped[1], 200);
  }
  return null;
}

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    try {
      blocks.push(JSON.parse(match[1] as string));
    } catch {
      // A broken block is not a fact.
    }
  }
  return blocks;
}

function textOf(value: unknown): string | null {
  if (typeof value === "string") return clip(value, 200);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/**
 * Facts a person could read. The words after the main heading come first, because a menu or a
 * banner above it often names other prices.
 */
export function seenFacts(html: string): SeenFacts {
  const { all, heading, after } = readWords(html);
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const find = (pattern: RegExp) => first(after, pattern) ?? first(all, pattern);
  return {
    title: clip(heading ?? "", 200) ?? clip(titleTag ?? "", 200),
    price: priceIn(after) ?? priceIn(all),
    stock: find(STOCK),
    shipping: find(SHIPPING),
    returns: find(RETURNS),
    checkout: find(CHECKOUT),
  };
}

/** Facts an agent would take from JSON-LD and the page's own product tags. */
export function agentFacts(html: string): AgentFacts {
  const facts: AgentFacts = { ...emptySeen(), currency: null, availability: null };
  facts.title = meta(html, ["og:title"]);
  facts.price = meta(html, ["product:price:amount", "og:price:amount"]);
  facts.currency = meta(html, ["product:price:currency", "og:price:currency"]);
  facts.availability = meta(html, ["og:availability", "product:availability"]);
  facts.stock = facts.availability;
  for (const block of jsonLdBlocks(html)) {
    const products = mainProducts(block);
    const product = products[0];
    if (!product) continue;
    facts.title = textOf(product.name) ?? facts.title;
    // The walk visits the last offer first. Keep the order the page wrote them in.
    const offers = offersOf(product).reverse();
    if (!offers.length) continue;
    const prices = offers.flatMap(pricesOf);
    if (prices.length) {
      const [low, high] = [Math.min(...prices), Math.max(...prices)];
      facts.price = low === high ? String(low) : `${low} to ${high}`;
    }
    const given = (field: string) => offers.map((offer) => offer[field]).find(Boolean);
    facts.currency = textOf(given("priceCurrency")) ?? facts.currency;
    // Sizes can differ, so every different stock word is kept.
    const stock = new Set(offers.map((offer) => textOf(offer.availability)).filter(Boolean));
    if (stock.size) facts.availability = [...stock].join(", ");
    facts.stock = facts.availability;
    const kept = (value: unknown) => (value ? clip(JSON.stringify(value), 2000) : null);
    facts.shipping = kept(given("shippingDetails") ?? product.shippingDetails);
    facts.returns = kept(given("hasMerchantReturnPolicy") ?? product.hasMerchantReturnPolicy);
    break;
  }
  return facts;
}

export function captureFacts(html: string): CaptureFacts {
  const seen = seenFacts(html);
  const agent = agentFacts(html);
  return { seen, agent, disputes: disputeNotes(seen, agent) };
}

export const DISPUTE_LIMITS =
  "This record says what the page and its agent-readable data showed at that time. It does not prove that a buyer agreed to those terms, and it does not decide a card dispute.";
