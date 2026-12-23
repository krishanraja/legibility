// Stripe webhook signature verification, extracted from the route so it can be tested
// directly. Importing the route file would pull in createFileRoute and the whole router.
//
// This is hand-rolled crypto that decides whether a payment event is authentic, so it is
// the highest-value test target in the repository. See src/lib/api/stripe-signature.test.ts.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Stripe rejects events older than this many seconds (replay protection). */
export const REPLAY_WINDOW_SECONDS = 300;

/**
 * Verify a Stripe `stripe-signature` header against the raw request body.
 *
 * Header shape: `t=<unix_seconds>,v1=<hex_hmac>[,v0=...]`
 * The signed payload is `${t}.${rawBody}`, HMAC-SHA256 with the endpoint secret.
 *
 * @param nowMs injectable clock, so replay-window behaviour is testable without faking time
 */
export function verifySignature(
  payload: string,
  header: string | null,
  secret: string,
  nowMs: number = Date.now(),
): boolean {
  if (!header) return false;

  // Stripe may send more than one v1 signature while an endpoint secret
  // rotates. A single timestamp must cover the exact, unparsed request body.
  const parts = header.split(",").map((pair) => pair.trim());
  const timestamps = parts.filter((p) => p.startsWith("t="));
  if (timestamps.length !== 1) return false;
  const t = timestamps[0].slice(2);
  if (!/^\d{1,12}$/.test(t)) return false;
  const ts = Number(t);

  // Absolute value, so a timestamp far in the future is rejected too, not just an old one.
  const age = Math.abs(Math.floor(nowMs / 1000) - ts);
  if (age > REPLAY_WINDOW_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest();
  return parts.some(
    (part) =>
      /^v1=[0-9a-f]{64}$/.test(part) &&
      timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")),
  );
}

const SUB_STATUS = new Set(["trialing", "active", "past_due", "canceled", "incomplete"]);

/** Map a Stripe subscription status onto the set the `subscriptions` table accepts. */
export function mapStatus(s: string): string {
  if (SUB_STATUS.has(s)) return s;
  if (s === "unpaid") return "past_due";
  // A paused subscription may resume with the same Stripe ID. Keep the
  // portal available and do not issue another checkout or mark it terminal.
  if (s === "paused") return "incomplete";
  return "canceled";
}
