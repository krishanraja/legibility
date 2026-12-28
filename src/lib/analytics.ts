import { canMeasureNow, sendMeasurement } from "./measurement";
import { growthEventParams, type GrowthEvent } from "@/lib/api/attribution";

/**
 * The events this product emits, named once.
 *
 * A closed list rather than free-form strings, for the same reason FailureReason is a closed
 * list: a typo in an event name does not fail, it silently produces a second funnel that
 * nobody notices is missing half the data.
 */
export type ProductEvent =
  | "basket_checked"
  | "check_submitted"
  | "check_returned"
  | "check_failed"
  | "capture_submitted"
  | "capture_succeeded"
  | "pricing_plan_clicked"
  | "signin_opened";

export function capture(event: ProductEvent, properties: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  try {
    sendMeasurement(event, properties);
  } catch {
    // Never let measurement become the incident. A dropped event is a gap in a chart; a
    // throw here is a visitor who cannot finish the thing being measured.
  }
}

/**
 * A2: the three growth events, sent to GA4 (gtag) and PostHog under the same names, with the
 * invitation id and the channel label only. Never an email, an IP, a product input or a key:
 * growthEventParams drops everything else and anything malformed.
 *
 *   generate_lead  a Founding 200 or enrolment form submitted
 *   sign_up        a verified account created (once, decided by the server)
 *   test_run       a completed run-first test or dashboard test
 */
export function trackGrowth(
  event: GrowthEvent,
  invitationId: string | null | undefined,
  channel: string | null | undefined,
) {
  if (!canMeasureNow()) return;
  const params = growthEventParams(invitationId, channel);
  try {
    (globalThis as { gtag?: (...args: unknown[]) => void }).gtag?.("event", event, params);
  } catch {
    /* as above */
  }
  try {
    sendMeasurement(event, params);
  } catch {
    /* as above */
  }
}
