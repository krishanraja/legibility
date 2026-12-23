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
  "Keep the usable markup. Ask your developer to fix the JSON-LD issue below, then check this homepage again. Individual products, prices and stock remain unverified.";
