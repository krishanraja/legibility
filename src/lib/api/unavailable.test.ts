import { afterEach, describe, expect, it, vi } from "vitest";

import { LookupUnavailable, orUnavailable } from "./unavailable";

const request = new Request("https://legibility.io/api/v1/read_product", { method: "POST" });

afterEach(() => vi.restoreAllMocks());

describe("a failed lookup is a 503, not a 401 or a 402", () => {
  it("answers with retry-after and says nothing was charged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await orUnavailable(async () => {
      throw new LookupUnavailable("entitlement", "57P01");
    })({ request });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    const body = await res.json();
    expect(body.error).toBe("temporarily_unavailable");
    expect(body.message).toMatch(/nothing was read or charged/i);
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
