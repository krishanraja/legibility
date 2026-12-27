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
    ? "Older check, made in a less careful way"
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
  if (!observed(after))
    return "The new check did not finish, so we cannot say whether the problem is fixed.";
  if (!observed(before))
    return "We have a new result. The earlier check did not finish, so we cannot say what changed.";
  if (destination(before) !== destination(after))
    return "Your address now leads to a different page, so we cannot compare the two checks.";
  if (!before.readable && after.readable)
    return hasProductIssue(before.detail)
      ? "We did not see the price or stock problem this time."
      : "We now find the basic details that were missing.";
  if (before.readable && !after.readable)
    return hasProductIssue(after.detail)
      ? "We now find a problem with the price or stock details."
      : "We no longer find the basic details on this page.";
  if (hasMarkupIssue(before.detail) && !hasMarkupIssue(after.detail) && after.readable)
    return "We did not see the earlier problem this time.";
  if (
    before.method === after.method &&
    before.detail === after.detail &&
    before.reason === after.reason
  )
    return "Nothing we check has changed.";
  return "Some of what we found has changed.";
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
