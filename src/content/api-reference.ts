// The facts behind the public /docs/errors and /docs/rate-limits pages.
//
// These pages used to be written by hand and drifted from the code: they promised daily caps,
// concurrency limits, a 451 takedown error and a request_id on every error, none of which the
// API has ever done. The facts now live here, and api-reference.test.ts checks them against the
// sources that actually decide the behaviour (the rate_check migration, the plans seed and the
// error literals in the API routes). If a test here fails, the page is wrong, not the test.

import { PAYMENT_ATTEMPTS_PER_MINUTE } from "../lib/api/rate-limit";

/** Per-plan request budget. rate_check() allows plans.rate_per_sec * 60 calls per minute. */
export type RateRow = { planId: string; plan: string; perMinute: number };

export const RATE_LIMITS: RateRow[] = [
  { planId: "free", plan: "Free", perMinute: 60 },
  { planId: "starter", plan: "Starter", perMinute: 600 },
  { planId: "growth", plan: "Growth", perMinute: 3000 },
];

/** Budget for an account with no active or trialing subscription (rate_check fallback). */
export const NO_SUBSCRIPTION_PER_MINUTE = 60;

/** Window length in seconds. rate_check() returns it as reset_seconds. */
export const RATE_WINDOW_SECONDS = 60;

/** REST errors. `error` is the stable machine-readable field. */
export type ErrorRow = { status: number; error: string; when: string };

const accessUnavailable =
  "This attempt stopped before a new read or charge. An earlier call may have counted. Wait for Retry-After, then reuse its Idempotency-Key or check usage.";

export const REST_ERRORS: ErrorRow[] = [
  { status: 400, error: "invalid_json", when: "Send valid UTF-8 JSON no larger than 32 KiB." },
  {
    status: 401,
    error: "unauthorized",
    when: "No Authorization header, or the lgk_ key is unknown or revoked.",
  },
  {
    status: 402,
    error: "quota_exceeded",
    when: "A Free account has used its included trusted reads for this calendar month (UTC).",
  },
  {
    status: 402,
    error: "cost_fuse",
    when: "A Free account has hit its usage safety limit. Add a plan to continue.",
  },
  {
    status: 402,
    error: "trial_used_up",
    when: "A 30-day trial has used its reads, and the Free plan's reads for this month are used too. Nothing was charged.",
  },
  {
    status: 405,
    error: "method_not_allowed",
    when: "Wrong HTTP method. Use POST for the v1 tools.",
  },
  {
    status: 422,
    error: "invalid_request",
    when: "Check the selector and threshold. Compare 2 to 5 public URLs. For a selected storefront variant, send its barcode to read_product.",
  },
  {
    status: 429,
    error: "rate_limited",
    when: "Over your plan's per-minute budget. Wait for retry-after seconds.",
  },
  {
    status: 403,
    error: "source_restricted",
    when: "This product was removed or access is disallowed. Choose another permitted source.",
  },
  {
    status: 409,
    error: "read_pending",
    when: "The first call is still in progress. Wait for Retry-After and reuse its key and input.",
  },
  {
    status: 409,
    error: "read_recorded",
    when: "Read the receipt for the earlier call. This retry did not spend a second read.",
  },
  {
    status: 409,
    error: "idempotency_conflict",
    when: "This key belongs to another operation. Check the original path and input.",
  },
  {
    status: 409,
    error: "outcome_conflict",
    when: "A different outcome is already on file for this read. The first one is unchanged.",
  },
  {
    status: 422,
    error: "unmatched_read",
    when: "Use the request_id of a trusted read from your account, or the individual item in a comparison.",
  },
  {
    status: 422,
    error: "invalid_retry_key",
    when: "Use 1 to 128 ASCII letters, digits, dots, dashes, underscores or colons.",
  },
  {
    status: 429,
    error: "allowance_busy",
    when: "Reads in progress or a plan change affect this allowance. Wait for Retry-After.",
  },
  {
    status: 502,
    error: "invalid_worker_result",
    when: "Check the exact item, identifier and size with the seller. The response could not be verified. No trusted read was counted.",
  },
  {
    status: 502,
    error: "offer_unverified",
    when: "The service held back a priced result. Confirm the offer directly with the seller. An individual held read uses no allowance.",
  },
  {
    status: 502,
    error: "search_unavailable",
    when: "The name search did not answer, so this does not mean that the product was not found. Use read_product with the exact URL or barcode. No trusted read was counted.",
  },
  {
    status: 502,
    error: "source_unconfirmed",
    when: "Source access or the stored result could not be confirmed. No trusted read was counted.",
  },
  {
    status: 503,
    error: "outcome_unconfirmed",
    when: "Send the same report again. The first request may already have saved it.",
  },
  {
    status: 503,
    error: "usage_unconfirmed",
    when: "Your original read may have been recorded. Reuse its Idempotency-Key or check Usage before starting a new read.",
  },
  {
    status: 502,
    error: "upstream_unavailable",
    when: "The reader could not complete this call. For a comparison, inspect the error on each item.",
  },
  {
    status: 503,
    error: "external_worker_not_configured",
    when: "The product reader is unavailable. Wait before starting a new call.",
  },
  {
    status: 503,
    error: "temporarily_unavailable",
    when: accessUnavailable,
  },
].sort((a, b) => a.status - b.status);

/** Our own codes move in the version of 28 July 2026, which keeps the older numbers for itself. */
export const MCP_CODE_SHIFT =
  "In protocol version 2026-07-28, add 80 to every code from -32099 to -32090: -32099 becomes -32019 and -32090 becomes -32010. The meaning is the same.";

/** JSON-RPC errors from POST /api/mcp, with the HTTP status that carries them. */
export type McpErrorRow = { status: number | string; code: number; when: string };

export const MCP_ERRORS: McpErrorRow[] = [
  { status: 200, code: -32700, when: "The request body is not valid JSON." },
  {
    status: 400,
    code: -32600,
    when: "Invalid JSON-RPC message. Use a string or safe integer ID on requests. Omit it on notifications. No read was charged.",
  },
  {
    status: 400,
    code: -32020,
    when: "The MCP-Protocol-Version, Mcp-Method or Mcp-Name header is missing or disagrees with the body. No read was charged.",
  },
  {
    status: 400,
    code: -32022,
    when: "Unsupported protocol version. error.data.supported lists the versions you can use. No read was charged.",
  },
  { status: "200, or 404 in 2026-07-28", code: -32601, when: "Unknown JSON-RPC method." },
  {
    status: "200, or 400 in 2026-07-28",
    code: -32602,
    when: "Unknown tool name, malformed protocol version, or missing version or capabilities in params._meta.",
  },
  {
    status: 402,
    code: -32098,
    when: "Your monthly or Free safety limit was reached, or both the trial and Free reads have been used.",
  },
  {
    status: 401,
    code: -32096,
    when: "tools/call without a valid key while pay per call is switched off. The message says where to get a free key.",
  },
  {
    status: 503,
    code: -32097,
    when: accessUnavailable,
  },
  {
    status: 429,
    code: -32099,
    when: `Over your plan's per-minute budget or more than ${PAYMENT_ATTEMPTS_PER_MINUTE} x402 attempts per minute from one IP address on this server.`,
  },
  {
    status: "401, 409, 422, 429",
    code: -32095,
    when: "The read could not start. See error.data.error for the retry, key or allowance code above and error.data.receipt if available.",
  },
  {
    status: 503,
    code: -32094,
    when: "The usage receipt is unconfirmed. Reuse the original Idempotency-Key or check Usage.",
  },
  {
    status: 503,
    code: -32092,
    when: "We could not verify the payment or its record. This call stopped before settlement.",
  },
  {
    status: 503,
    code: -32091,
    when: "Settlement is unconfirmed. Do not pay again. Check your payment history and contact support.",
  },
  {
    status: 409,
    code: -32090,
    when: "Payment is pending or already settled. Do not send another payment. Contact support if the product did not arrive.",
  },
  { status: 405, code: -32000, when: "GET instead of POST." },
];
