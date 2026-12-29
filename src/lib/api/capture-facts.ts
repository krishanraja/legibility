// What a person can read on a page, and what an agent can take from the page's own data.
// Scripts are not run. A fact that is not in the HTML we received is left empty, never guessed.
import { Parser } from "htmlparser2";
import { amount, mainProducts } from "./product-markup";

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

export type DisputeNote = {
  topic: "price" | "item" | "terms";
  seen: string | null;
  agent: string | null;
  same: boolean;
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

const PRICE =
  /(?:£|\$|€|USD|GBP|EUR)\s?\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{2})\s?(?:USD|GBP|EUR)/i;
const STOCK = /\b(?:in stock|out of stock|sold out|available|unavailable|pre-?order)\b/i;
const SHIPPING =
  /\b(?:free (?:shipping|delivery)|ships? in|delivery in|standard delivery)[^.!?]{0,80}/i;
const RETURNS = /\b(?:returns?|refunds?)[^.!?]{0,100}/i;
const CHECKOUT = /\b(?:checkout|place order|pay now|order total)[^.!?]{0,80}/i;

/** Visible words, with scripts and styles left out. */
export function visibleText(html: string): string {
  let skip = 0;
  const parts: string[] = [];
  const parser = new Parser({
    onopentag(name) {
      if (name === "script" || name === "style" || name === "noscript") skip++;
    },
    onclosetag(name) {
      if ((name === "script" || name === "style" || name === "noscript") && skip) skip--;
    },
    ontext(text) {
      if (!skip) parts.push(text);
    },
  });
  parser.write(html);
  parser.end();
  return parts.join(" ").replace(/\s+/g, " ").trim();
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

function offerOf(product: Record<string, unknown>): Record<string, unknown> | null {
  const offers = product.offers;
  if (Array.isArray(offers) && offers[0] && typeof offers[0] === "object")
    return offers[0] as Record<string, unknown>;
  if (offers && typeof offers === "object") return offers as Record<string, unknown>;
  return null;
}

function textOf(value: unknown): string | null {
  if (typeof value === "string") return clip(value, 200);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/** Facts a person could read, from the visible words and the title. */
export function seenFacts(html: string): SeenFacts {
  const text = visibleText(html);
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return {
    title: clip(titleTag ?? "", 200) ?? meta(html, ["og:title"]),
    price: first(text, PRICE) ?? meta(html, ["product:price:amount", "og:price:amount"]),
    stock: first(text, STOCK),
    shipping: first(text, SHIPPING),
    returns: first(text, RETURNS),
    checkout: first(text, CHECKOUT),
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
    const offer = offerOf(product);
    if (!offer) continue;
    const priced = amount(offer.price) ?? amount(offer.lowPrice);
    if (priced !== null) facts.price = String(priced);
    facts.currency = textOf(offer.priceCurrency) ?? facts.currency;
    facts.availability = textOf(offer.availability) ?? facts.availability;
    facts.stock = facts.availability;
    const shipping = offer.shippingDetails ?? product.shippingDetails;
    if (shipping) facts.shipping = clip(JSON.stringify(shipping), 200);
    const returns = offer.hasMerchantReturnPolicy ?? product.hasMerchantReturnPolicy;
    if (returns) facts.returns = clip(JSON.stringify(returns), 200);
    break;
  }
  return facts;
}

const same = (a: string | null, b: string | null) =>
  (a ?? "").replace(/\s+/g, " ").trim().toLowerCase() ===
  (b ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Side by side notes for a price dispute, an item dispute, and a terms dispute. */
export function disputeNotes(seen: SeenFacts, agent: AgentFacts): DisputeNote[] {
  return [
    { topic: "price", seen: seen.price, agent: agent.price, same: same(seen.price, agent.price) },
    { topic: "item", seen: seen.title, agent: agent.title, same: same(seen.title, agent.title) },
    {
      topic: "terms",
      seen: [seen.returns, seen.shipping, seen.checkout].filter(Boolean).join(" | ") || null,
      agent: [agent.returns, agent.shipping].filter(Boolean).join(" | ") || null,
      same: same(seen.returns, agent.returns) && same(seen.shipping, agent.shipping),
    },
  ];
}

export function captureFacts(html: string): CaptureFacts {
  const seen = seenFacts(html);
  const agent = agentFacts(html);
  return { seen, agent, disputes: disputeNotes(seen, agent) };
}

export const DISPUTE_LIMITS =
  "This record says what the page and its agent-readable data showed at that time. It does not prove that a buyer agreed to those terms, and it does not decide a card dispute.";
