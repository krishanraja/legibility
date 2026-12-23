import { beforeEach, describe, expect, it, vi } from "vitest";

import { LookupUnavailable } from "@/lib/api/unavailable";

/**
 * The auth path. validateApiKey decides who gets in, so the cases that matter are the
 * rejections: wrong prefix, revoked, unknown, and a database error (which must refuse the
 * caller without telling them that a good key is bad).
 *
 * The supabase client is mocked at the module boundary so no network or credentials are
 * needed. The chain is .from().select().eq().is().
 */

const row = {
  id: "3dd7ed98-287d-481c-a6c0-540a787bf824",
  user_id: "8d3004ce-c83e-4ba4-8e60-c5a320a56479",
  last_used_at: null,
  revoked_at: null,
};
const one = { status: 200, data: [row], error: null };
const isFn = vi.fn();
const eq = vi.fn(() => ({ is: isFn }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
const rpc = vi.fn();

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from, rpc },
}));

const { generateKeyMaterial, hashKey, recordKeyClient, validateApiKey } =
  await import("./api-keys.server");

beforeEach(() => vi.clearAllMocks());

describe("hashKey", () => {
  it("is sha256 hex, so 64 characters", () => {
    expect(hashKey("lgk_abc")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is deterministic", () => {
    expect(hashKey("lgk_abc")).toBe(hashKey("lgk_abc"));
  });

  it("differs for keys that differ by one character", () => {
    expect(hashKey("lgk_abc")).not.toBe(hashKey("lgk_abd"));
  });

  it("matches the published sha256 of the empty string", () => {
    // Pins the algorithm to sha256. If it is ever swapped, this fails immediately, and
    // every stored key_hash in the database would silently stop matching.
    expect(hashKey("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("generateKeyMaterial", () => {
  it("mints a key with the lgk_ prefix", () => {
    expect(generateKeyMaterial().key.startsWith("lgk_")).toBe(true);
  });

  it("derives prefix and last_four from the key itself", () => {
    const m = generateKeyMaterial();
    expect(m.prefix).toBe(m.key.slice(0, 12));
    expect(m.last_four).toBe(m.key.slice(-4));
    expect(m.prefix).toHaveLength(12);
    expect(m.last_four).toHaveLength(4);
  });

  it("stores the hash of the key, never the key", () => {
    const m = generateKeyMaterial();
    expect(m.key_hash).toBe(hashKey(m.key));
    expect(m.key_hash).not.toContain(m.key);
  });

  it("is unique across calls", () => {
    const keys = new Set(Array.from({ length: 50 }, () => generateKeyMaterial().key));
    expect(keys.size).toBe(50);
  });
});

describe("validateApiKey", () => {
  it("rejects null without touching the database", async () => {
    expect(await validateApiKey(null)).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("rejects an empty string without touching the database", async () => {
    expect(await validateApiKey("")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("rejects the old plk_ prefix, which the rebrand retired", async () => {
    expect(await validateApiKey("plk_still_using_the_old_prefix")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("rejects a bearer token that is not a Legibility key", async () => {
    expect(await validateApiKey("sk_live_something")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("looks the key up by hash, never by the key itself", async () => {
    isFn.mockResolvedValue(one);
    await validateApiKey("lgk_secret");
    expect(from).toHaveBeenCalledWith("api_keys");
    expect(eq).toHaveBeenCalledWith("key_hash", hashKey("lgk_secret"));
    // The plaintext key must never appear in a query argument.
    expect(JSON.stringify(eq.mock.calls)).not.toContain("lgk_secret");
  });

  it("filters out revoked keys in the query", async () => {
    isFn.mockResolvedValue(one);
    await validateApiKey("lgk_secret");
    expect(isFn).toHaveBeenCalledWith("revoked_at", null);
  });

  it("returns the principal for a valid key", async () => {
    isFn.mockResolvedValue(one);
    expect(await validateApiKey("lgk_valid")).toEqual({ userId: row.user_id, keyId: row.id });
  });

  it("returns null when no row matches", async () => {
    isFn.mockResolvedValue({ status: 200, data: [], error: null });
    expect(await validateApiKey("lgk_unknown")).toBeNull();
  });

  it("says the lookup failed on a database error, never that the key is unknown", async () => {
    isFn.mockResolvedValue({ status: 503, data: null, error: { message: "connection lost" } });
    await expect(validateApiKey("lgk_valid")).rejects.toBeInstanceOf(LookupUnavailable);
  });

  it("refuses even when an error arrives alongside data", async () => {
    isFn.mockResolvedValue({
      ...one,
      error: { message: "partial failure" },
    });
    await expect(validateApiKey("lgk_valid")).rejects.toBeInstanceOf(LookupUnavailable);
  });
});

describe("the first client that uses a key (A2)", () => {
  it("is recorded on the key's first use", async () => {
    isFn.mockResolvedValue(one);
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await validateApiKey("lgk_valid", { client: "curl" })).toEqual({
      userId: row.user_id,
      keyId: row.id,
    });
    expect(rpc).toHaveBeenCalledWith("record_key_client", { _key_id: row.id, _client: "curl" });
  });

  it("is not recorded once the key has been used, or with no client", async () => {
    isFn.mockResolvedValue({
      status: 200,
      data: [{ ...row, last_used_at: "2026-10-27T00:00:00Z" }],
      error: null,
    });
    await validateApiKey("lgk_valid", { client: "curl" });
    isFn.mockResolvedValue(one);
    await validateApiKey("lgk_valid", { client: null });
    await validateApiKey("lgk_valid");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never fails the call when the write fails", async () => {
    rpc.mockRejectedValue(new Error("connection lost"));
    await expect(recordKeyClient(row.id, "curl")).resolves.toBeUndefined();
    await recordKeyClient(row.id, null);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

it.each([
  { ...one, data: null },
  { ...one, data: [row, row] },
  { ...one, data: [{ ...row, user_id: "absent" }] },
  { ...one, data: [{ ...row, id: null }] },
  { ...one, data: [{ ...row, revoked_at: "2026-11-03T00:00:00Z" }] },
  { ...one, status: 202 },
  { ...one, error: { code: "private detail" } },
  undefined,
])(
  "keeps an ambiguous key response distinct from a successful empty lookup (%#)",
  async (reply) => {
    isFn.mockResolvedValue(reply);
    await expect(validateApiKey("lgk_valid", { client: "curl" })).rejects.toThrow(
      "key lookup failed (no answer)",
    );
    expect(rpc).not.toHaveBeenCalled();
  },
);
