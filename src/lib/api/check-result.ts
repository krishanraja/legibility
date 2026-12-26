import { ISSUE_SEPARATOR, isProductIssue, validEvidence } from "./markup-evidence";
import * as z from "zod/mini";
import {
  CHECK_DEPTH_LIMIT,
  HOMEPAGE_REASONS,
  normaliseDomainInput,
  type HomepageReason,
} from "./readability";

// The browser can validate the shape, identity and time of this response.
// Only the server has the secret needed to authenticate a save.
const result = z.strictObject({
  host: z.string().check(z.maxLength(253)),
  readable: z.boolean(),
  reason: z.nullable(z.enum(HOMEPAGE_REASONS)),
  method: z.enum(["jsonld", "opengraph", "none"]),
  detail: z.string().check(z.minLength(1), z.maxLength(512), z.regex(/^[^\r\n<>]+$/)),
  http_status: z.optional(z.int().check(z.gte(200), z.lte(599))),
  checked_at: z.iso.datetime(),
  signature: z.optional(z.string().check(z.regex(/^[0-9a-f]{64}$/))),
});

export type CheckResult = z.infer<typeof result>;

// A fresh verdict and a saved one must agree about what the measurements
// actually demonstrate. A redirect may record only another canonical host.
function checkDetail(host: string, evidence: string) {
  const redirect = evidence.match(/^(.+) \(redirected to ([a-z0-9.-]+)\)$/);
  if (redirect) {
    const to = normaliseDomainInput(redirect[2]);
    if ("error" in to || to.host !== redirect[2] || to.host === host) return null;
  }
  const detail = redirect?.[1] ?? evidence;
  if (!detail.trim() || detail.includes("(redirected to")) return null;
  const count = detail.split(ISSUE_SEPARATOR, 1)[0];
  const markup = /^(?:1 JSON-LD block|(?:[2-9]|[1-9]\d{1,5}) JSON-LD blocks)$/.test(count)
    ? "jsonld"
    : /^(?:[2-9]|[1-9]\d{1,5}) og: tags$/.test(count)
      ? "opengraph"
      : null;
  if (markup && !validEvidence(count, detail)) return null;
  return { detail, redirect: !!redirect, markup };
}

// Use one interpretation at display, save and readback. An omitted status
// in a new result means no HTTP response. Older rows use null for missing
// observations. Preserve those gaps without ignoring an explicit conflict.
export function consistentCheck({
  host,
  readable,
  method,
  reason,
  http_status: status,
  detail,
}: {
  host: string;
  readable: boolean;
  method: string;
  reason: HomepageReason | null;
  http_status?: number | null;
  detail: string | null;
}): boolean {
  const proof = detail === null ? null : checkDetail(host, detail);
  if (detail !== null && !proof) return false;
  if (readable) {
    return reason === null && (status === 200 || status === null) && proof?.markup === method;
  }
  if (method !== "none" || !reason || proof?.markup) return false;
  const evidence = proof?.detail ?? "";
  if (/\bHTTP\b/i.test(evidence)) {
    // Match the complete status, including the single-client 403 wording.
    // A timeout, a block or a missing field cannot be inferred from it.
    // Empty or partial responses and unresolved redirects can have a 2xx
    // or 3xx code. Only 200 is classified from the page body.
    const code = /^HTTP\s+([2-5]\d\d)(?:[ .:]|$)/i.exec(evidence);
    return (
      !!code &&
      code[1] !== "200" &&
      !/\bHTTP\b/i.test(evidence.slice(code[0].length)) &&
      reason === "error" &&
      (status === null || status === Number(code[1]))
    );
  }
  if (status === undefined) {
    if (!proof || proof.redirect || !["error", "timeout", "robots_disallowed"].includes(reason))
      return false;
  }
  if (status != null && status !== 200) {
    return reason === "error" && detail === null;
  }
  if (isProductIssue(evidence)) return reason === "no_structured_data" && status !== undefined;
  if (evidence === CHECK_DEPTH_LIMIT) return reason === "error" && status !== undefined;
  if (evidence === "200 with a challenge interstitial") return reason === "blocked";
  if (/^robots\.txt asks/i.test(evidence)) return status == null && reason === "robots_disallowed";
  if (/^The site did not (?:answer|respond)/i.test(evidence))
    return status == null && reason === "timeout";
  if (
    /^(?:We could not (?:check robots|reach the site|read a complete page)|The site leads to an address)/i.test(
      evidence,
    )
  )
    return status == null && reason === "error";
  if (/^(?:\d+ characters of text before scripts run|\d+B of HTML, only )/.test(evidence))
    return reason === "js_shell";
  if (
    /^(?:(?:\d+KB of HTML, )?No JSON-LD,|A JSON-LD (?:object|block) |None of the \d+ JSON-LD blocks passed\.)/i.test(
      evidence,
    )
  )
    return reason === "no_structured_data";
  // Historical observations can lack either detail or transport status.
  if (status == null) return true;
  return (
    reason === "js_shell" ||
    reason === "no_structured_data" ||
    (reason === "blocked" && detail === null)
  );
}
export function checkResult(
  body: unknown,
  input: string,
  responseTime: number,
): CheckResult | null {
  const parsed = result.safeParse(body);
  const target = normaliseDomainInput(input);
  if (!parsed.success || "error" in target || target.host !== parsed.data.host) return null;
  const value = parsed.data;
  // The same-origin HTTP Date is rounded down to the second. This is a
  // synchronous check capped at 12 seconds with no cached responses.
  const age = responseTime - Date.parse(value.checked_at);
  if (!Number.isFinite(age) || age < -1000 || age > 60_000) return null;

  return consistentCheck(value) ? value : null;
}

export const savedCheck = z.strictObject({
  ok: z.literal(true),
  emailed: z.boolean(),
  replay: z.optional(z.literal(true)),
});
