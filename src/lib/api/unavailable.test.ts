import { afterEach, describe, expect, it, vi } from "vitest";

import { LookupUnavailable, orUnavailable } from "./unavailable";

const request = new Request("https://legibility.io/api/v1/read_product", { method: "POST" });

afterEach(() => vi.restoreAllMocks());

describe("a failed lookup is a 503, not a 401 or a 402", () => {
  it("limits the assurance to this attempt and gives a safe retry path", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await orUnavailable(async () => {
      throw new LookupUnavailable("entitlement", "57P01");
    })({ request });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    const body = await res.json();
    expect(body.error).toBe("temporarily_unavailable");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body.message).toMatch(/this attempt.*no new read or charge/i);
    expect(body.message).toMatch(/earlier.*may have counted/i);
    expect(body.message).toContain("Idempotency-Key");
    expect(log).toHaveBeenCalledWith("[lookup]", "entitlement lookup failed (57P01)");
  });

  it("names a lookup that never answered", () => {
    expect(new LookupUnavailable("key", undefined).message).toBe("key lookup failed (no answer)");
  });

  it("passes an answer through, and never swallows another error", async () => {
    const ok = new Response("ok");
    expect(await orUnavailable(async () => ok)({ request })).toBe(ok);
    await expect(
      orUnavailable(async () => {
        throw new TypeError("a bug");
      })({ request }),
    ).rejects.toThrow("a bug");
  });
});
