import { describe, expect, it } from "vitest";
import { createLimiter, clientIp, limitPublicRequest, retryNotice } from "./rate-limit";

/**
 * The limiter is the only thing standing between an unauthenticated endpoint that makes
 * outbound requests on a caller's behalf and one browser tab in a loop. It is a floor rather
 * than a guarantee, so what matters is that it counts correctly, that the window actually
 * expires, and that its memory does not grow without bound on a warm instance.
 */

describe("createLimiter", () => {
  it("allows exactly max calls in the window and refuses the next", () => {
    const l = createLimiter(3, 1000);
    expect(l.limited("a", 0)).toBe(false);
    expect(l.limited("a", 1)).toBe(false);
    expect(l.limited("a", 2)).toBe(false);
    expect(l.limited("a", 3)).toBe(true);
  });

  it("counts each key separately", () => {
    const l = createLimiter(1, 1000);
    expect(l.limited("a", 0)).toBe(false);
    expect(l.limited("b", 0)).toBe(false);
    expect(l.limited("a", 0)).toBe(true);
  });

  it("forgets calls once the window has passed", () => {
    const l = createLimiter(1, 1000);
    expect(l.limited("a", 0)).toBe(false);
    // Exactly one window later the first call has aged out and the budget is free again.
    expect(l.limited("a", 1000)).toBe(false);
  });

  it("keeps a caller refused while their own refused attempts are still in the window", () => {
    // A refused call is recorded, so hammering the endpoint extends the refusal rather than
    // letting a caller cycle the budget by spending it faster than it expires.
    const l = createLimiter(1, 1000);
    expect(l.limited("a", 0)).toBe(false);
    expect(l.limited("a", 500)).toBe(true);
    expect(l.limited("a", 1000)).toBe(true);
    // Only once every attempt, refused ones included, has aged out does it open again.
    expect(l.limited("a", 2001)).toBe(false);
  });

  it("records the attempt even when refusing, so a caller in a loop stays refused", () => {
    const l = createLimiter(1, 1000);
    l.limited("a", 0);
    expect(l.limited("a", 100)).toBe(true);
    expect(l.limited("a", 200)).toBe(true);
  });

  it("reuses expired slots when a new address arrives", () => {
    const small = createLimiter(1, 1000, 2);
    small.limited("old-1", 0);
    small.limited("old-2", 0);
    expect(small.limited("fresh", 5000)).toBe(false);
    expect(small.limited("old-1", 5000)).toBe(false);
    expect(small.limited("fresh", 5000)).toBe(true);
  });

  it("defaults the clock to now", () => {
    const l = createLimiter(1, 60_000);
    expect(l.limited("a")).toBe(false);
    expect(l.limited("a")).toBe(true);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) =>
    new Request("https://legibility.io/api/check", { method: "POST", headers });

  it("takes the leftmost x-forwarded-for entry, which is the one the platform saw", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
  });

  it("trims surrounding whitespace", () => {
    expect(clientIp(req({ "x-forwarded-for": "  1.2.3.4  , 5.6.7.8" }))).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(req({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });

  it("falls back past an empty x-forwarded-for rather than keying on the empty string", () => {
    // An empty header would otherwise produce "" and put every such caller in one bucket.
    expect(clientIp(req({ "x-forwarded-for": "", "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });

  it("returns a constant when no address header is present", () => {
    expect(clientIp(req({}))).toBe("unknown");
  });
});

describe("bounded cooldowns", () => {
  it.each([0, -1, 1.2, NaN, Infinity])("refuses unusable counts and durations (%s)", (value) => {
    expect(() => createLimiter(value, 60000)).toThrow(RangeError);
    expect(() => createLimiter(10, value)).toThrow(RangeError);
    expect(() => createLimiter(10, 60000, value)).toThrow(RangeError);
  });
  it("does not mistake storage trouble for a cooldown", () => {
    expect(retryNotice(new Response(null, { status: 503 }))).toBeNull();
    expect(
      retryNotice(new Response(null, { status: 409, headers: { "retry-after": "5" } })),
    ).toBeNull();
  });
  it("gives the earliest whole second after a refusal without forgetting that attempt", () => {
    const limit = createLimiter(2, 60000);
    expect(limit.take("a", 0)).toBeNull();
    expect(limit.take("a", 1000)).toBeNull();
    expect(limit.take("a", 29420)).toEqual({ reason: "rate", seconds: 32 });
    expect(limit.take("a", 61000)).toBeNull();
    expect(limit.take("a", 89419)).toEqual({ reason: "rate", seconds: 32 });
    expect(limit.take("a", 150000)).toBeNull();
  });
  it("holds live windows at capacity, accepts established callers and reuses expired slots", () => {
    const limit = createLimiter(2, 60000, 2);
    expect(limit.take("a", 0)).toBeNull();
    expect(limit.take("b", 500)).toBeNull();
    expect(limit.take("a", 5000)).toBeNull();
    expect(limit.take("c", 60000)).toEqual({ reason: "busy", seconds: 1 });
    expect(limit.take("c", 60500)).toBeNull();
    expect(limit.take("a", 60500)).toBeNull();
    expect(limit.take("a", 60501)).toEqual({ reason: "rate", seconds: 60 });
    expect(limit.take("d", 120499)).toEqual({ reason: "busy", seconds: 1 });
    expect(limit.take("d", 120500)).toBeNull();
  });
  it("rounds up each kind of HTTP pause and advertises only a time a caller can use", async () => {
    const cap = createLimiter(1, 60000, 1);
    const first = new Request("https://example.invalid");
    const second = new Request("https://example.invalid", {
      headers: { "x-real-ip": "192.0.2.2" },
    });
    expect(limitPublicRequest(cap, first)).toBeNull();
    const rate = limitPublicRequest(cap, first)!;
    expect(rate.status).toBe(429);
    expect(rate.headers.get("cache-control")).toBe("no-store");
    expect(rate.headers.get("retry-after")).toBe("60");
    expect(retryNotice(rate)).toBe("Too many requests. Wait a minute, then try again.");
    const busy = limitPublicRequest(cap, second)!;
    expect(busy.status).toBe(503);
    expect(retryNotice(busy)).toBe("The service is busy. Wait a minute, then try again.");
    await expect(busy.json()).resolves.toMatchObject({ error: "temporarily_unavailable" });
    for (const value of [null, "0", "x", "2.4", "-1", "86400", "1", "45"]) {
      const headers = new Headers();
      if (value !== null) headers.set("retry-after", value);
      const s = retryNotice(new Response(null, { status: 429, headers }), "checks");
      expect(s).toBe(
        `Too many checks. Wait ${value === "1" ? "1 second" : value === "45" ? "45 seconds" : "a minute"}, then try again.`,
      );
    }
  });
});
