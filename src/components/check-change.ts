import type { CheckRow } from "@/lib/api/check-history";
import type { CheckResult } from "@/lib/api/check-result";
import { usedTagCount, verdictLabel } from "@/lib/api/cohort";
import { PRODUCT_FIX, hasMarkupIssue, hasProductIssue } from "@/lib/api/markup-evidence";
import { REASON_FIX } from "@/lib/api/readability";

export type Reading = Pick<
  CheckResult,
  "host" | "checked_at" | "method" | "readable" | "reason"
> & {
  detail: string | null;
  http_status?: number | null;
  legacy?: boolean;
};
export function fromHistory(check: CheckRow): Reading {
  const { host, checked_at, method, readable, detail, http_status, failure_reason } = check;
  return {
    host,
    checked_at,
    method,
    readable,
    detail,
    http_status,
    reason: failure_reason,
    legacy: usedTagCount(check),
  };
}

export function label(r: Reading) {
  return r.legacy
    ? "Earlier checker · tag contents unverified"
    : verdictLabel(r.readable, r.reason, r.detail);
}
function observed(r: Reading) {
  return (
    !r.legacy &&
    r.http_status === 200 &&
    (r.readable || r.reason === "no_structured_data" || r.reason === "js_shell")
  );
}
function destination(r: Reading) {
  return r.detail?.match(/\(redirected to ([a-z0-9.-]+)\)$/)?.[1] ?? r.host;
}
export function compareChecks(before: Reading | undefined, after: Reading) {
  if (
    !before ||
    before.host !== after.host ||
    !(Date.parse(before.checked_at) < Date.parse(after.checked_at))
  )
    return null;
  if (!observed(after)) return "The new check cannot confirm a repair.";
  if (!observed(before))
    return "This page has a new reading. The earlier check cannot confirm what changed.";
  if (destination(before) !== destination(after))
    return "The destination changed. Compare the pages before judging a repair.";
  if (!before.readable && after.readable)
    return hasProductIssue(before.detail)
      ? "The product data problem was not seen this time."
      : "The checker now finds markup.";
  if (before.readable && !after.readable)
    return hasProductIssue(after.detail)
      ? "The checker now finds a problem in the product data."
      : "The checker no longer finds usable markup.";
  if (hasMarkupIssue(before.detail) && !hasMarkupIssue(after.detail) && after.readable)
    return "The earlier JSON-LD warning was not seen this time.";
  if (
    before.method === after.method &&
    before.detail === after.detail &&
    before.reason === after.reason
  )
    return "The recorded evidence is unchanged.";
  return "The recorded evidence changed.";
}
export function describe(r: Reading) {
  return [
    new Date(r.checked_at).toISOString(),
    label(r),
    r.method,
    r.http_status ? "HTTP " + r.http_status : "No status recorded",
    r.detail ?? "No detail recorded",
  ].join(" · ");
}
export function developerNote(after: Reading, before?: Reading) {
  const change = compareChecks(before, after);
  return [
    "Homepage check for " + after.host,
    hasProductIssue(after.detail)
      ? "Initial HTML only. The product data was not compared with what a shopper sees."
      : "Initial HTML only. Product pages, prices and stock were not checked.",
    ...(before && change ? ["Before · " + describe(before), change] : []),
    "Latest · " + describe(after),
    !after.legacy && after.reason
      ? hasProductIssue(after.detail)
        ? PRODUCT_FIX
        : REASON_FIX[after.reason]
      : "Check the original page and repeat the test after any changes.",
  ].join("\n\n");
}
