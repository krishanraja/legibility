import { sendMeasurement } from "./measurement";

// Browser errors can include complete source URLs, session fragments,
// database messages and input values. Report only a closed classification.
export function reportError(error: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  const expected = ["TypeError", "SyntaxError", "RangeError", "ReferenceError", "AbortError"];
  const kind = error instanceof Error && expected.includes(error.name) ? error.name : "Error";
  const fields = {
    $exception_type: kind,
    $exception_message: context.deliberate === true ? "Test exception" : "Page failed to load",
    boundary: context.boundary === "tanstack_root_error_component" ? "root" : "client",
    deliberate: context.deliberate === true,
  };
  console.error("[legibility] client error", fields);
  try {
    sendMeasurement("$exception", fields);
  } catch {
    // A blocked reporter must never prevent recovery.
  }
}

/**
 * Deliberately throws, so the monitoring path can be proven rather than assumed.
 *
 * The brief asks for the wiring to be proved by throwing something on purpose. Exposed on
 * window in the browser so it can be triggered from a console on any environment without
 * shipping a route that a crawler could find and fire.
 */
export function throwTestError(note = "deliberate test exception") {
  const e = new Error(`[legibility] ${note}`);
  reportError(e, { deliberate: true });
  return e;
}

if (typeof window !== "undefined") {
  (
    globalThis as { __legibilityThrowTestError?: typeof throwTestError }
  ).__legibilityThrowTestError = throwTestError;
}
