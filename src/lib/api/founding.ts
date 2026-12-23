// A3: the run-first Founding 200 page. The rules, the words and the limits, in one place.
//
// A builder tries Legibility on one of their own products in two minutes with no signup. The
// result shows inline; only then are they asked for an email, which gets a fixed-template
// verification link and nothing they typed. After verification they get a key and the report.
//
// The offer follows FOUNDING_AUTO_TRIAL (A8). Off, the default, a new key is a Free key and
// every word is what the Free plan allows: up to 1,000 trusted reads a month, no enforced end
// date, no unlimited use, no waived charges, no price; a trial is Krish's click. On, a new key
// comes with the default trial, and the page says what that trial is. No booking link anywhere
// (Ruling, Krish, 2026-10-27: reply to book).
import { API_BASE, DEMO_GTIN, MCP_URL } from "@/config/product";
import type { Touch } from "@/lib/api/attribution";
import {
  cleanPage,
  hasStorefrontSelection,
  isPublicPage,
  publicReference,
  VARIANT_MESSAGE,
} from "./public-reference";
import { TRIAL_DEFAULTS } from "@/lib/api/trial";

/**
 * The limits, proposed for Krish's approval in the A3 pull request. Every one is counted in
 * the database (claim_founding_run), so a restart or a new instance resets none of them.
 * The ceiling covers estimates, including a hold for each pending test. Tests are free.
 */
export const FOUNDING_LIMITS = {
  perIpPerDay: 5,
  perDomainPerDay: 20,
  runsPerDay: 200,
  costCeilingUsdPerDay: 3,
} as const;

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type FoundingInput =
  | { kind: "url"; value: string; domain: string }
  | { kind: "gtin"; value: string; domain: null };

const GTIN = /^(\d{8}|\d{12}|\d{13}|\d{14})$/;

/** One product page URL (http or https, a real host) or one barcode, or null. */
export function parseFoundingInput(raw: unknown): FoundingInput | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  const digits = value.replace(/[\s-]/g, "");
  if (GTIN.test(digits)) return { kind: "gtin", value: digits, domain: null };
  if (value.length > 2048 || !isPublicPage(value)) return null;
  const url = new URL(value);
  const host = url.hostname;
  return { kind: "url", value: publicReference(url.href), domain: host };
}

/** A real input is the builder's own, not the demo barcode every sample uses. */
export function isRealInput(input: FoundingInput): boolean {
  return !(input.kind === "gtin" && input.value === DEMO_GTIN);
}

export type FoundingForm = {
  input: FoundingInput;
  use_case: string;
  interface: "rest" | "mcp";
  stores: string;
};

/** The form, validated, or a plain message saying what to fix. */
export function parseFoundingForm(
  body: Record<string, unknown>,
): { ok: true; form: FoundingForm } | { ok: false; message: string } {
  const input = parseFoundingInput(body.input);
  if (!input) return { ok: false, message: REFUSALS.invalid_input };
  if (input.kind === "url" && hasStorefrontSelection(new URL(input.value)))
    return { ok: false, message: VARIANT_MESSAGE };
  const use_case = typeof body.use_case === "string" ? body.use_case.trim() : "";
  const stores = typeof body.stores === "string" ? body.stores.trim() : "";
  if (use_case.length > 2000 || stores.length > 500) {
    return { ok: false, message: "That is longer than we can keep. Shorten it and run again." };
  }
  const iface = body.interface === "mcp" ? "mcp" : "rest";
  return { ok: true, form: { input, use_case, interface: iface, stores } };
}

export type RefusalReason =
  | "ip_limit"
  | "domain_limit"
  | "daily_runs"
  | "busy"
  | "cost_ceiling"
  | "challenge"
  | "paused"
  | "invalid_input";

/** Every refusal, in plain words. None mentions a price, and none charges anyone. */
export const REFUSALS: Record<RefusalReason, string> = {
  ip_limit: `You have run the test ${FOUNDING_LIMITS.perIpPerDay} times today. Come back tomorrow or use your API key.`,
  domain_limit:
    "That site has been tested a lot today. Try a product from another site, or come back tomorrow.",
  daily_runs:
    "The test has reached its limit for today. Nothing has been charged to anyone. Come back tomorrow.",
  busy: "Other product tests are in progress. Please try again in a minute.",
  cost_ceiling:
    "The test has reached its limit for today. Nothing has been charged to anyone. Come back tomorrow.",
  challenge: "Complete the check that you are a person, then run the test again.",
  paused: "The test is paused right now. Nothing has been charged to anyone.",
  invalid_input:
    "Enter a public product page without sign-in details, or a valid barcode of 8, 12, 13 or 14 digits.",
};

export function refusalFor(reason: string): string {
  return REFUSALS[reason as RefusalReason] ?? REFUSALS.paused;
}

/**
 * Cloudflare Turnstile: true only when Cloudflare says the token is good. No secret, a
 * network failure or anything unexpected is false, so a run without the challenge is refused.
 */
export async function verifyTurnstile(
  token: unknown,
  secret: string | undefined,
  ip: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!secret || typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return false;
  }
  try {
    const res = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.status !== 200) return false;
    const body = (await res.json()) as { success?: unknown } | null;
    return body?.success === true;
  } catch {
    return false;
  }
}

/** A trusted read: a product came back at or above the 0.7 gate. */
export function isTrusted(stamp: { product_returned: boolean | null; confidence: number | null }) {
  return stamp.product_returned === true && (stamp.confidence ?? 0) >= 0.7;
}

/** The curl command with the builder's own input, ready to paste. */
export function curlFor(input: FoundingInput, key: string): string {
  const body = JSON.stringify(input.kind === "url" ? { url: input.value } : { gtin: input.value });
  return `curl -X POST ${API_BASE}/read_product \\
  -H "authorization: Bearer ${key}" \\
  -H "content-type: application/json" \\
  -d '${body.replace(/'/g, "'\\''")}'`;
}

/** An MCP client config pointing at the server with the builder's key. */
export function mcpConfigFor(key: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        legibility: { url: MCP_URL, headers: { Authorization: `Bearer ${key}` } },
      },
    },
    null,
    2,
  );
}

/**
 * What a builder may have typed into "what you are building" that must never leave the app:
 * addresses, URLs, IPs and barcodes are replaced before the export carries it.
 */
export function scrubFreeText(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+/g, "[removed]")
    .replace(/\bhttps?:\/\/\S+/gi, "[removed]")
    .replace(/\bwww\.\S+/gi, "[removed]")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "[removed]")
    .replace(/\b\d{8,14}\b/g, "[removed]")
    .slice(0, 2000);
}

/**
 * The magic-link request for the email step. Supabase sends its own fixed template; all the
 * app adds is where the link lands (the entry id only) and sign-up metadata (the entry id and
 * the attribution touch). Nothing the visitor typed (input, use case, stores) goes anywhere
 * near the email.
 */
export function verificationOptions(origin: string, entryId: string, touch: Touch | null) {
  return {
    emailRedirectTo: `${origin}/founding-200?entry=${encodeURIComponent(entryId)}`,
    data: { founding_entry: entryId, ...(touch ? { attribution: touch } : {}) },
  };
}

// ---------------------------------------------------------------------------- the words

/**
 * The words. `offer` is the Free plan's wording, shown while FOUNDING_AUTO_TRIAL is off (a new
 * key is a Free key); `offerWithTrial` is shown only while it is on (a new key comes with the
 * default trial). Pick between them with offerText, never by hand.
 */
export const COPY = {
  title: "The Founding 200",
  lead: "Try Legibility on one of your own products in about two minutes. You do not need an account to run the test.",
  offer:
    "A new key starts on the Free plan with up to 1,000 trusted reads a month. No card needed. You can request a 30-day free trial in exchange for feedback. We review each request.",
  offerWithTrial: `We offer new members a 30-day free trial in exchange for feedback. When activated, it includes up to ${TRIAL_DEFAULTS.allowance.toLocaleString("en-US")} trusted reads over ${TRIAL_DEFAULTS.days} days with no card. After that your account stays on the Free plan.`,
  scope:
    "Legibility reads structured product pages (schema.org JSON-LD), Shopify stores and barcodes. Below a 0.7 confidence it returns no product rather than a guess.",
  emailAsk:
    "Want a key and this report? Enter your email and we will send you a sign-in link. That link is the only email we send before you confirm.",
  sent: "Check your inbox for a sign-in link. Open it in any browser to see the saved report and check your API access.",
  fitNote:
    "This product met the 0.7 confidence threshold. Check the variant, price and stock at the source before relying on them.",
  nonFitNote:
    "We could not read this product with confidence today. Legibility reads structured pages, Shopify stores and barcodes, so your key will work best on those. You can still use it: a read that returns no product is never charged.",
  callOffer: (contact: string) =>
    `Want a test report on more of your products and a 25-minute call? Email ${contact} and Krish will set it up with you.`,
} as const;

/**
 * The offer the page shows, from FOUNDING_AUTO_TRIAL: the trial's own allowance only when a
 * new key really gets it, so turning the flag on or off can never leave the page promising
 * the other.
 */
export function offerText(autoTrial: boolean): string {
  return autoTrial ? COPY.offerWithTrial : COPY.offer;
}

/** Phrases no page or message here may contain (A3 test 7). */
export const FORBIDDEN_COPY: RegExp[] = [
  /calendly/i,
  /cal\.com/i,
  /book a (call|time|slot|meeting|demo)/i,
  /schedule a (call|meeting|demo)/i,
  /\bmainnet\b/i,
  /\bunlimited\b/i,
  /\bwaive/i,
  /\$\s?\d/,
  /\bprice[ds]? (at|from)\b/i,
  /\u2014/,
];

/** What the page shows of a read: the fields a builder checks, never the raw envelope. */
export type FoundingReport = {
  as_of?: string;
  tested?: FoundingInput;
  sourcePage?: string;
  fromCache?: boolean;
  title: string | null;
  brand: string | null;
  price: { low: number | null; high: number | null; currency: string | null } | null;
  availability: string | null;
  confidence: number | null;
  method: string | null;
  cost_usd: number;
  legibility_id: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function reportFrom(
  envelope: unknown,
  input?: FoundingInput,
  verifiedSource?: string | null,
): FoundingReport {
  const e = (envelope && typeof envelope === "object" ? envelope : {}) as Record<string, unknown>;
  const p = (e.product && typeof e.product === "object" ? e.product : null) as Record<
    string,
    unknown
  > | null;
  const price = (p?.price && typeof p.price === "object" ? p.price : null) as Record<
    string,
    unknown
  > | null;
  const sourcePage =
    input?.kind === "url" && p && verifiedSource && isPublicPage(verifiedSource)
      ? cleanPage(verifiedSource)
      : null;
  return {
    ...(input ? { tested: input } : {}),
    ...(sourcePage && input?.kind === "url" && sourcePage !== cleanPage(input.value)
      ? { sourcePage }
      : {}),
    ...(e.cached === true ? { fromCache: true } : {}),
    ...(typeof e.as_of === "string" && Number.isFinite(Date.parse(e.as_of))
      ? { as_of: e.as_of }
      : {}),
    title: str(p?.title) ?? str(p?.name),
    brand: str(p?.brand),
    price: price
      ? { low: num(price.low), high: num(price.high), currency: str(price.currency) }
      : null,
    availability: str(p?.availability),
    confidence: num(e.confidence),
    method: str(e.method),
    cost_usd: num(e.cost_usd) ?? 0,
    legibility_id: str(e.legibility_id),
  };
}
