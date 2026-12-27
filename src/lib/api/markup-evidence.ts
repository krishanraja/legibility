// Only known parser findings can accompany a successful count. Keep this
// small vocabulary shared between the browser and the server. Never put a
// script's source or a page's own diagnostic in a receipt.
export const JSON_ISSUES = {
  invalid: "A JSON-LD block contains invalid JSON. Check the quotes, brackets and commas.",
  duplicate:
    "A JSON-LD object repeats a field name. Give each field one value or a list of values.",
  type: "A JSON-LD block has no usable @type. Use a type name or a list of type names.",
  external: "A JSON-LD script has a src attribute. Remove src and put the data inside the script.",
  unclosed: "A JSON-LD script has no closing tag. Close the script after the JSON.",
} as const;
export type MarkupIssue = (typeof JSON_ISSUES)[keyof typeof JSON_ISSUES];

// A page about one product can have readable markup and still leave a machine
// without a dependable price or stock status. That is a failed check.
export const PRODUCT_ISSUES = {
  broken:
    "The JSON-LD Product contains invalid JSON, so its price and stock are lost. Check the quotes, brackets and commas.",
  price: "The JSON-LD Product has no usable price. Add price and priceCurrency to its offer.",
  range: "The JSON-LD Product has a highPrice below its lowPrice. Correct the range.",
  conflict:
    "The JSON-LD Product price differs from the price in the page’s own price tag. Give both the price a shopper pays.",
  stock:
    "The JSON-LD Product has no stock status. Add availability to its offer, spelled in lower case.",
} as const;
export type ProductIssue = (typeof PRODUCT_ISSUES)[keyof typeof PRODUCT_ISSUES];
const productFindings: string[] = Object.values(PRODUCT_ISSUES);

export const isProductIssue = (evidence: string) => productFindings.includes(evidence);
// The verified detail can also have a trailing redirect destination.
export function hasProductIssue(detail?: string | null) {
  return !!detail && productFindings.some((issue) => detail.startsWith(issue));
}
export const PRODUCT_COPY =
  "This page describes a product, but it does not give AI assistants and search engines a price and stock status that they can rely on.";
export const PRODUCT_FIX =
  "Ask your web team to correct the price or stock details. Make sure they match what a shopper sees, then check again.";

const findings = Object.values(JSON_ISSUES);
export const ISSUE_SEPARATOR = " passed. ";
export function withIssue(count: string, issue: MarkupIssue | null) {
  return issue ? `${count}${ISSUE_SEPARATOR}${issue}` : count;
}

export function validEvidence(count: string, detail: string) {
  return detail === count || findings.some((issue) => detail === withIssue(count, issue));
}

// The verified detail can also have a trailing redirect destination.
export function hasMarkupIssue(detail?: string | null) {
  return !!detail && findings.some((issue) => detail.includes(issue));
}

export const MIXED_GUIDANCE =
  "Ask your web team to repair the broken part, then check this homepage again. We have not checked your product pages, prices or stock.";
