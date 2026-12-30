import { PRODUCT_ISSUES, type ProductIssue } from "./markup-evidence";

/**
 * Does a page's own product markup give a machine a price and a stock status?
 *
 * The older rule asked only whether some markup existed. On 25 December 2026 it passed eight
 * shops whose product data was broken, incomplete or at odds with the page. This one judges
 * a single product the page describes. A list of products is left alone, because a listing
 * can reasonably leave prices to the product pages.
 *
 * It reads one response and runs no scripts. It cannot see markup that a script adds later,
 * or a stock message that only a shopper sees. The walks use a stack for the same reason
 * initial-markup.ts does: page data can be nested deeply enough to exhaust a recursive one.
 */

type Entry = Record<string, unknown>;

const PRODUCT =
  /^(?:https?:\/\/schema\.org\/)?(?:Product|ProductGroup|ProductModel|IndividualProduct)$/;
const PRODUCT_SOURCE = /"@type"\s*:\s*\[?\s*"(?:https?:\/\/schema\.org\/)?Product(?:Group)?"/;

const isEntry = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isProduct = (entry: Entry) =>
  [entry["@type"]].flat().some((type) => typeof type === "string" && PRODUCT.test(type));

/** A block that fails to parse still says in its text that it meant to describe a product. */
export const claimsProduct = (source: string) => PRODUCT_SOURCE.test(source);

/** Visit entries reachable through the named fields. Arrays are transparent. */
function reach(start: unknown, visit: (entry: Entry) => string[]) {
  const pending = [start];
  while (pending.length) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
    } else if (isEntry(value)) {
      for (const field of visit(value)) pending.push(value[field]);
    }
  }
}

/** Products the page is about. Items in a list or a "related" field are not. */
export function mainProducts(root: unknown): Entry[] {
  const found: Entry[] = [];
  reach(root, (entry) => {
    if (!isProduct(entry)) return ["@graph", "mainEntity"];
    found.push(entry);
    return [];
  });
  return found;
}

export function offersOf(product: Entry): Entry[] {
  const found: Entry[] = [];
  reach(product, (entry) => {
    if (entry !== product && !isProduct(entry)) found.push(entry);
    return ["offers", "hasVariant"];
  });
  return found;
}

// Schema.org asks for a plain number. Accept the two common ways of grouping
// thousands and a decimal comma. Anything else is not a price a machine can use.
const PLAIN = /^\d+(?:\.\d+)?$/;
const COMMA_GROUPS = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const DECIMAL_COMMA = /^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/;

export function amount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (PLAIN.test(text)) return Number(text);
  if (COMMA_GROUPS.test(text)) return Number(text.replaceAll(",", ""));
  if (DECIMAL_COMMA.test(text)) return Number(text.replaceAll(".", "").replace(",", "."));
  return null;
}

export function pricesOf(offer: Entry): number[] {
  const specifications = [offer.priceSpecification].flat().filter(isEntry);
  return [offer.price, offer.lowPrice, offer.highPrice, ...specifications.map((s) => s.price)]
    .map(amount)
    .filter((price) => price !== null);
}

/** The price a page also states in its meta tags, which feeds and link previews use. */
export type PriceTag = { amounts: number[]; currency: string | null };

function conflicts(offers: Entry[], tag: PriceTag): boolean {
  const tagged = tag.amounts.filter((price) => price > 0);
  if (!tagged.length) return false;
  const currencies = offers.map((offer) => offer.priceCurrency).filter(Boolean);
  // Two currencies can both be right. Only the same currency can contradict itself.
  if (tag.currency && currencies.length && !currencies.includes(tag.currency)) return false;
  const prices = offers.flatMap(pricesOf);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return !tagged.some((price) => price >= low - 0.01 && price <= high + 0.01);
}

export function productIssue(
  products: Entry[],
  tag: PriceTag,
  broken: boolean,
): ProductIssue | null {
  if (!products.length) return broken ? PRODUCT_ISSUES.broken : null;
  if (new Set(products.map((product) => String(product.name))).size > 1) return null;
  const offers = products.flatMap(offersOf);
  if (!offers.some((offer) => pricesOf(offer).length)) return PRODUCT_ISSUES.price;
  const inverted = offers.some((offer) => {
    const [low, high] = [amount(offer.lowPrice), amount(offer.highPrice)];
    return low !== null && high !== null && high < low;
  });
  if (inverted) return PRODUCT_ISSUES.range;
  if (conflicts(offers, tag)) return PRODUCT_ISSUES.conflict;
  return offers.some((offer) => offer.availability) ? null : PRODUCT_ISSUES.stock;
}
