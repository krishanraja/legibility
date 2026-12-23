// Per-IP rate limiting for the unauthenticated public endpoints.
//
// Lifted out of src/routes/api/check.ts so /api/check and /api/capture share one
// implementation rather than each growing their own. Two copies of a limiter drift, and the
// one that drifts is always the one nobody tested.
//
// Deliberately not a fifth piece of infrastructure. It counts per serverless instance, so it
// is a floor rather than a guarantee: it stops one browser hammering an endpoint, which is
// the realistic abuse. A determined distributed caller is bounded instead by the timeouts and
// byte caps at the call sites, which is why those exist rather than being left to defaults.
//
// Authenticated API traffic is limited elsewhere and properly, against the database, in
// src/integrations/supabase/rate-limit.server.ts. This is only for the front door.

export const HOMEPAGE_CHECKS_PER_MINUTE = 10;
export const PAYMENT_ATTEMPTS_PER_MINUTE = 60;

export type Wait = { reason: "rate" | "busy"; seconds: number };
export type Limiter = {
  // Record one attempt. A refusal still consumes a place in the rolling window.
  take(key: string, now?: number): Wait | null;
  limited(key: string, now?: number): boolean;
};

/** Only the most recent max attempts can affect the next decision. Entries
 * stay in order of last use. At capacity, an expired oldest entry frees a
 * slot. Never evict an active limit or pretend a new caller spent a quota. */
export function createLimiter(max: number, windowMs: number, maxKeys = 5000): Limiter {
  if (![max, windowMs, maxKeys].every((value) => Number.isSafeInteger(value) && value > 0)) {
    throw new RangeError("Rate limits require positive integer counts and durations.");
  }
  const hits = new Map<string, number[]>();
  function take(key: string, now = Date.now()): Wait | null {
    const previous = hits.get(key);
    if (!previous && hits.size >= maxKeys) {
      const [oldest, attempts] = hits.entries().next().value!;
      const delay = attempts[attempts.length - 1] + windowMs - now;
      if (delay > 0) return { reason: "busy", seconds: Math.ceil(delay / 1000) };
      hits.delete(oldest);
    }

    const recent = (previous ?? []).filter((t) => now - t < windowMs);
    const refused = recent.length === max;
    if (refused) recent.shift();
    recent.push(now);
    hits.delete(key);
    hits.set(key, recent);
    return refused
      ? { reason: "rate", seconds: Math.ceil((recent[0] + windowMs - now) / 1000) }
      : null;
  }
  return { take, limited: (key, now) => take(key, now) !== null };
}

/** A caller denied by the per-instance capacity has a different recovery
 * path from a visitor who has exhausted their own minute budget. */
export function limitPublicRequest(
  limiter: Limiter,
  request: Request,
  subject: "requests" | "checks" = "requests",
) {
  const wait = limiter.take(clientIp(request));
  if (!wait) return null;
  const full = wait.reason === "busy";
  return Response.json(
    {
      error: full ? "temporarily_unavailable" : "rate_limited",
      message: full
        ? "The service is busy. Try again shortly."
        : `Too many ${subject}. Try again shortly.`,
    },
    {
      status: full ? 503 : 429,
      headers: { "cache-control": "no-store", "retry-after": String(wait.seconds) },
    },
  );
}

// A proxy can omit the header. Keep the original one-minute advice if so.
export function retryNotice(response: Response, subject: "requests" | "checks" = "requests") {
  if (response.status !== 429 && !(response.status === 503 && response.headers.has("retry-after")))
    return null;
  const seconds = Number(response.headers.get("retry-after"));
  const duration =
    Number.isInteger(seconds) && seconds > 0 && seconds < 60
      ? `${seconds} ${seconds === 1 ? "second" : "seconds"}`
      : "a minute";
  const message = response.status === 503 ? "The service is busy." : `Too many ${subject}.`;
  return `${message} Wait ${duration}, then try again.`;
}

/**
 * The caller's address, as far as it can be known behind a proxy.
 *
 * x-forwarded-for is a client-settable header that the platform appends to, so the leftmost
 * entry is the one Vercel saw and everything after it is whatever the client claimed. Taking
 * the first entry is the convention; it is also spoofable, which is why this bounds abuse
 * rather than preventing it, and why nothing security-relevant is keyed on it.
 */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}
