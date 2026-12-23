import { beforeEach, describe, expect, it, vi } from "vitest";
import { reserveRead } from "./read-receipt";
import { LookupUnavailable } from "./unavailable";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
const owner = { userId: "owner", keyId: "key" };
const invoke = (key: string | null = "a-unique-request") =>
  reserveRead(owner, "/api/v1/read_product", { url: "https://retailer.example/private" }, key);
beforeEach(() => {
  vi.resetAllMocks();
  h.rpc.mockImplementation(async (_name, args) => ({
    data: { state: "reserved", delivery_id: args._delivery_id },
    status: 200,
    error: null,
  }));
});
describe("read admission", () => {
  it("passes opaque stable operation hashes, never raw client text or selectors", async () => {
    const a = await invoke(),
      b = await invoke();
    expect(a.ok && b.ok && a.deliveryId !== b.deliveryId).toBe(true);
    const pairs = h.rpc.mock.calls.map(([, args]) => args);
    expect(pairs[0]._retry_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(pairs[1]._input_hash).toBe(pairs[0]._input_hash);
    expect(pairs[1]._retry_hash).toBe(pairs[0]._retry_hash);
    expect(JSON.stringify(pairs)).not.toMatch(/retailer|a-unique-request/);
    await invoke(null);
    expect(h.rpc.mock.calls[2][1]).toMatchObject({ _retry_hash: null, _input_hash: null });
  });
  it.each(["", "a b", "x".repeat(129)])(
    "refuses invalid header %s before any reservation",
    async (value) => {
      expect(await invoke(value)).toMatchObject({ ok: false, status: 422 });
      expect(h.rpc).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["revoked", 401],
    ["busy", 429],
    ["pending", 409],
    ["conflict", 409],
  ])("maps %s to a refusal", async (state, status) => {
    h.rpc.mockResolvedValueOnce({ data: { state }, status: 200, error: null });
    expect(await invoke()).toMatchObject({ ok: false, status });
  });
  it("provides the earlier receipt with no repeated product", async () => {
    const receipt = { status: 200, billable: true, request_id: "req_abc" };
    h.rpc.mockResolvedValueOnce({
      data: { state: "recorded", ...receipt },
      status: 200,
      error: null,
    });
    const decision = await invoke();
    expect(decision).toMatchObject({
      ok: false,
      status: 409,
      body: { error: "read_recorded", receipt },
    });
    expect(JSON.stringify(decision)).not.toContain("retailer");
  });
  it("can check a receipt at quota without allocating a fresh read", async () => {
    h.rpc.mockResolvedValueOnce({ data: { state: "busy" }, status: 200, error: null });
    const result = await reserveRead(
      owner,
      "/read",
      { gtin: "8076800195057" },
      "original",
      1,
      true,
    );
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ _delivery_id: null, _fanout: 1 });
    expect(result).toMatchObject({ ok: false, status: 429 });
  });
  it.each([403, 422, 502, 503])(
    "does not reissue an old reference for a failed %i result",
    async (status) => {
      h.rpc.mockResolvedValueOnce({
        data: { state: "recorded", status, billable: false, request_id: "req_old" },
        status: 200,
        error: null,
      });
      expect(await invoke()).toMatchObject({
        ok: false,
        status: 409,
        body: { error: "read_recorded", receipt: { status, billable: false, request_id: null } },
      });
    },
  );
  it.each([
    { status: 503, data: null, error: { code: "57P01" } },
    { status: 200, error: null, data: { state: "reserved", delivery_id: crypto.randomUUID() } },
    { status: 200, error: null, data: { state: "recorded", billable: "true" } },
  ])("fails safely for an unconfirmed lease", async (reply) => {
    h.rpc.mockResolvedValueOnce(reply);
    await expect(invoke()).rejects.toThrow(LookupUnavailable);
  });
});
