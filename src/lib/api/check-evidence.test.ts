import { describe, it, expect } from "vitest";
import { checkResult, consistentCheck } from "./check-result";
import { observation } from "./check-history";
import { CHECK_DEPTH_LIMIT, classify, type FailureReason } from "./readability";
import { waitlistPage } from "./waitlist-report";

const id = crypto.randomUUID();
const host = "merchant.example";
const checked_at = "2025-11-21T08:00:00.000Z";
const now = Date.parse(checked_at) + 100;
const request = {
  id: crypto.randomUUID(),
  email: "owner@example.test",
  company: null,
  status: "pending",
  source: "checker",
  created_at: checked_at,
  approved_at: null,
  check_id: id,
};
function consistent(
  reason: FailureReason,
  status: number | undefined,
  detail: string,
  expected: boolean,
) {
  const fresh = {
    host,
    checked_at,
    method: "none",
    readable: false,
    reason,
    http_status: status,
    detail,
  };
  const saved = {
    id,
    host,
    checked_at,
    method: "none",
    readable: false,
    failure_reason: reason,
    http_status: status ?? null,
    detail,
  };
  expect(checkResult(fresh, host, now) !== null).toBe(expected);
  expect(observation.safeParse(saved).success).toBe(expected);
  expect(waitlistPage.safeParse([{ ...request, domain_checks: saved }]).success).toBe(expected);
}
describe("consistent negative evidence in a new check, owner history and staff queue", () => {
  it.each([
    ["error", 503, "HTTP 503 from upstream."],
    ["error", 403, "HTTP 403 on one request. Inconclusive. We could not confirm a block."],
    ["error", 401, "HTTP 401 (redirected to shop.example)"],
    ["error", 429, "HTTP 429: Please wait"],
    ["error", 200, CHECK_DEPTH_LIMIT],
    ["no_structured_data", 200, "1KB of HTML, no JSON-LD, 0 og: tags"],
    ["no_structured_data", 200, "No JSON-LD, 0 og: tags"],
    ["js_shell", 200, "40000B of HTML, only 120B of readable text"],
    ["js_shell", 200, "150 characters of text before scripts run (fewer than 500)"],
    ["blocked", 200, "200 with a challenge interstitial"],
    ["robots_disallowed", undefined, "robots.txt asks machines to skip this page."],
    ["timeout", undefined, "The site did not answer within 12 seconds."],
    ["error", undefined, "We could not reach the site."],
    [
      "error",
      undefined,
      "We could not check robots.txt, so we stopped before reading the page. Try again later.",
    ],
    [
      "error",
      undefined,
      "The site leads to an address that is not on the public internet, so we did not read it.",
    ],
    ["error", undefined, "We could not read a complete page within the check limits."],
    [
      "error",
      undefined,
      "We could not read a complete page: the site answered 202, which is not a finished page.",
    ],
    ["error", 402, "HTTP 402: payment required. We did not pay."],
  ] as const)("keeps %s with %s and %s", (reason, status, detail) =>
    consistent(reason, status, detail, true),
  );
  it.each([
    ["no_structured_data", 503, "HTTP 503 from upstream."],
    ["no_structured_data", 503, "No JSON-LD, 0 og: tags"],
    ["no_structured_data", 200, "HTTP 503"],
    ["no_structured_data", 200, "200 with a challenge interstitial"],
    ["no_structured_data", 200, "The site did not respond in time."],
    [
      "no_structured_data",
      200,
      "The site leads to an address that is not on the public internet, so we did not read it.",
    ],
    ["no_structured_data", 200, "robots.txt asks machines to skip this page."],
    ["no_structured_data", 200, "137 characters of text before scripts run (fewer than 500)"],
    ["no_structured_data", 200, CHECK_DEPTH_LIMIT],
    ["error", 504, "HTTP 503"],
    ["error", 503, "HTTP 5031"],
    ["error", 500, "HTTP 500X"],
    ["error", 200, "HTTP 200"],
    ["error", 404, "HTTP 404 HTTP 503"],
    ["js_shell", 200, "A JSON-LD block contains invalid JSON."],
    ["js_shell", 200, "None of the 2 JSON-LD blocks passed. A JSON-LD block has no usable @type."],
    ["js_shell", 200, "A JSON-LD object repeats a field name."],
    ["error", 503, "Connection failed"],
    ["error", 503, "HTTP 503 (redirected to merchant.example)"],
    ["blocked", 403, "HTTP 403"],
    ["blocked", 200, "No JSON-LD, 1 og: tag"],
    ["blocked", 200, "Could not connect"],
    ["blocked", 200, "HTTP 200"],
    ["js_shell", 302, "Redirect in progress"],
    ["js_shell", undefined, "HTTP 503"],
    ["js_shell", 200, "1 JSON-LD block"],
    ["robots_disallowed", 502, "HTTP 502"],
    ["timeout", 200, "Timeout"],
    ["timeout", undefined, "We could not reach the site."],
    ["error", undefined, "The site did not answer within 12 seconds."],
    ["timeout", undefined, "robots.txt asks machines to skip this page."],
  ] as const)("rejects %s with %s and %s", (reason, status, detail) =>
    consistent(reason, status, detail, false),
  );
  it.each([200, 201, 204, 206, 301, 302, 304, 308, 401, 402, 403, 404, 429, 500, 503])(
    "preserves an actual single-fetch verdict at HTTP %d",
    (status) => {
      const result = classify(status, "<main>one</main>", false);
      expect(result.reason).not.toBeNull();
      consistent(result.reason!, status, result.detail, true);
    },
  );
  const legacy = {
    host,
    readable: false,
    method: "none",
    reason: "error",
    http_status: null,
    detail: null,
  } as const;
  it("keeps older gaps separate from a new check and respects explicit status evidence", () => {
    expect(consistentCheck(legacy)).toBe(true);
    expect(consistentCheck({ ...legacy, http_status: undefined })).toBe(false);
    expect(consistentCheck({ ...legacy, http_status: 503 })).toBe(true);
    expect(consistentCheck({ ...legacy, reason: "no_structured_data", http_status: 503 })).toBe(
      false,
    );
    expect(consistentCheck({ ...legacy, http_status: 200, reason: "blocked" })).toBe(true);
    expect(consistentCheck({ ...legacy, detail: "HTTP 503" })).toBe(true);
    expect(consistentCheck({ ...legacy, detail: "HTTP 503", http_status: undefined })).toBe(false);
    expect(consistentCheck({ ...legacy, detail: "HTTP 503", reason: "js_shell" })).toBe(false);
    expect(consistentCheck({ ...legacy, reason: "js_shell", http_status: 200 })).toBe(true);
    expect(consistentCheck({ ...legacy, reason: "no_structured_data", http_status: 200 })).toBe(
      true,
    );
    expect(
      consistentCheck({ ...legacy, reason: "blocked", http_status: 200, detail: "4 og: tags" }),
    ).toBe(false);
  });
});
