import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * issueKey: the one way a key is issued (the dashboard and the Founding 200 page). One active
 * key per account, the full key returned once, only the hash stored, the touch attached.
 */

type Reply = { status: number; data: unknown; error: unknown };
const h = vi.hoisted(() => ({
  status: 200,
  lookupError: false,
  previous: [] as { id: string }[],
  existing: [] as { id: string }[],
  insertResult: null as Reply | Error | null,
  inserted: [] as Record<string, unknown>[],
  readBack: vi.fn(),
  update: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({ status: h.status, data: h.previous, error: null }),
          is: async () => ({
            status: h.status,
            data: h.existing,
            error: h.lookupError ? {} : null,
          }),
          eq: () => ({ retry: () => ({ single: h.readBack }) }),
        }),
      }),
      insert: (row: Record<string, unknown>) => {
        h.inserted.push(row);
        return {
          select: () => ({
            single: async () => {
              if (h.insertResult instanceof Error) throw h.insertResult;
              return h.insertResult ?? { status: 201, data: { id: row.id }, error: null };
            },
          }),
        };
      },
      update: (value: Record<string, unknown>) => ({
        eq: () => ({
          eq: () => ({ is: () => ({ select: () => ({ single: () => h.update(value) }) }) }),
        }),
      }),
    }),
    rpc: h.rpc,
  },
}));

const { hashKey, issueKey, revokeKey } = await import("./api-keys.server");

beforeEach(() => {
  h.existing = [];
  h.previous = [];
  h.lookupError = false;
  h.status = 200;
  h.inserted.length = 0;
  h.insertResult = null;
  h.readBack.mockReset().mockResolvedValue({ status: 200, data: null, error: null });
  h.update.mockReset();
  h.rpc.mockReset();
  h.rpc.mockResolvedValue({ data: null, error: null });
});

const COOKIE = `lg_touch=${encodeURIComponent(
  JSON.stringify({
    utm_source: "outreach",
    utm_medium: "introduction",
    invitation_id: "legibility:x",
    touched_at: new Date(Date.now() - 60_000).toISOString(),
  }),
)}`;

describe("issueKey", () => {
  it("issues a key once, storing only its hash, and attaches the session's touch", async () => {
    const issued = await issueKey("user-1", "founding-200", COOKIE);
    expect(issued?.key).toMatch(/^lgk_/);
    expect(issued?.keyId).toBe(h.inserted[0].id);
    expect(issued?.keyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(h.inserted[0]).toMatchObject({ user_id: "user-1", name: "founding-200" });
    expect(h.inserted[0].key_hash).toBe(hashKey(issued!.key));
    expect(JSON.stringify(h.inserted)).not.toContain(issued!.key);
    const [fn, args] = h.rpc.mock.calls[0];
    expect(fn).toBe("record_key_creation");
    expect(args).toMatchObject({
      _key_id: h.inserted[0].id,
      _touch: { invitation_id: "legibility:x" },
    });
  });

  it("passes no touch when the session has none", async () => {
    await issueKey("user-1", "default", null);
    expect(h.rpc.mock.calls[0][1]).toEqual({ _key_id: h.inserted[0].id, _touch: null });
  });

  it("returns null when the account already has an active key", async () => {
    h.existing = [{ id: "old" }];
    expect(await issueKey("user-1", "default", null)).toBeNull();
    expect(h.inserted).toHaveLength(0);
  });

  it("throws when the key cannot be written", async () => {
    h.insertResult = { status: 503, data: null, error: { message: "down" } };
    await expect(issueKey("user-1", "default", null)).rejects.toThrow("Could not create key.");
  });

  it("never fails the key on attribution", async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
    expect(await issueKey("user-1", "default", null)).not.toBeNull();
    h.rpc.mockRejectedValueOnce(new Error("down"));
    expect(await issueKey("user-1", "default", null)).not.toBeNull();
  });
});

it("does not issue when the key list failed", async () => {
  h.lookupError = true;
  await expect(issueKey("user-1", "default", null)).rejects.toThrow("Could not check");
  expect(h.inserted).toHaveLength(0);
});

it("treats a racing second key as already active", async () => {
  h.insertResult = { status: 409, data: null, error: { code: "23505" } };
  expect(await issueKey("user-1", "default", null)).toBeNull();
  expect(h.rpc).not.toHaveBeenCalled();
});

it("only explicit dashboard creation replaces a revoked key", async () => {
  h.previous = [{ id: "revoked" }];
  expect(await issueKey("user-1", "founding-200", null, true)).toBeNull();
  expect(h.inserted).toHaveLength(0);
  expect(await issueKey("user-1", "default", null)).not.toBeNull();
  expect(h.inserted).toHaveLength(1);
});

it("requires a confirmed preflight before creating anything", async () => {
  h.status = 202;
  await expect(issueKey("user-1", "default", null)).rejects.toThrow("Could not check");
  expect(h.inserted).toHaveLength(0);
});
const confirmed = (change: Record<string, unknown> = {}) => ({
  status: 200,
  data: { ...h.inserted[0], revoked_at: null, ...change },
  error: null,
});

it.each([
  new Error("connection detail"),
  { status: 503, error: {}, data: null },
  { status: 201, error: null, data: { id: "wrong" } },
])("recovers a matching active key after a lost insert (%#)", async (failure) => {
  h.insertResult = failure;
  h.readBack.mockImplementationOnce(async () => confirmed());
  const issued = await issueKey("user-1", "default", null);
  expect(issued?.keyId).toBe(h.inserted[0].id);
  expect(hashKey(issued!.key)).toBe(h.inserted[0].key_hash);
  expect(h.inserted).toHaveLength(1);
  expect(h.readBack).toHaveBeenCalledOnce();
  expect(h.rpc).toHaveBeenCalledOnce();
});

it.each([
  { user_id: "another" },
  { id: "other" },
  { revoked_at: "2026-10-30T00:00:00Z" },
  { key_hash: "other" },
  { revoked_at: undefined },
])("withholds the key if a readback disagrees (%#)", async (change) => {
  h.insertResult = new Error("connection detail");
  h.readBack.mockImplementationOnce(async () => confirmed(change));
  await expect(issueKey("user-1", "default", null)).rejects.toThrow("Could not create key.");
  expect(h.inserted).toHaveLength(1);
  expect(h.rpc).not.toHaveBeenCalled();
});
it("keeps a second failure private", async () => {
  h.insertResult = new Error("first connection detail");
  h.readBack.mockRejectedValueOnce(new Error("second connection detail"));
  await expect(issueKey("user-1", "default", null)).rejects.toThrow("Could not create key.");
  expect(h.inserted).toHaveLength(1);
  expect(h.rpc).not.toHaveBeenCalled();
});

describe("revokeKey", () => {
  const stopped = { id: "one", user_id: "owner", revoked_at: "2026-12-23T00:00:00Z" };
  it("accepts the matching revocation and makes no additional request", async () => {
    h.update.mockResolvedValueOnce({ status: 200, error: null, data: stopped });
    await expect(revokeKey("owner", "one")).resolves.toBeUndefined();
    expect(h.readBack).not.toHaveBeenCalled();
  });
  it.each([
    new Error("connection detail"),
    { status: 202, error: null, data: stopped },
    { status: 200, error: null, data: { ...stopped, id: "other" } },
    { status: 200, error: {}, data: stopped },
  ])("checks the exact row after a lost response (%#)", async (problem) => {
    if (problem instanceof Error) h.update.mockRejectedValueOnce(problem);
    else h.update.mockResolvedValueOnce(problem);
    h.readBack.mockResolvedValueOnce({ status: 200, error: null, data: stopped });
    await expect(revokeKey("owner", "one")).resolves.toBeUndefined();
    expect(h.update).toHaveBeenCalledOnce();
    expect(h.readBack).toHaveBeenCalledOnce();
  });
  it.each([
    { status: 202, error: null, data: stopped },
    { status: 200, error: {}, data: stopped },
    { status: 200, error: null, data: { ...stopped, revoked_at: null } },
    { status: 200, error: null, data: { ...stopped, revoked_at: "invalid" } },
    { status: 200, error: null, data: { ...stopped, user_id: "other" } },
  ])("does not assure the user the key is revoked without confirmation (%#)", async (reply) => {
    h.update.mockResolvedValueOnce({ status: 503, error: {}, data: null });
    h.readBack.mockResolvedValueOnce(reply);
    await expect(revokeKey("owner", "one")).rejects.toThrow("Could not revoke key.");
    expect(h.update).toHaveBeenCalledOnce();
  });
});
