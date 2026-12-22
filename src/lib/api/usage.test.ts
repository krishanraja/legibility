import { beforeEach, describe, expect, it, vi } from "vitest";

import { stampFromResponse } from "./meter";
import { recordUsage } from "./usage";

const h = vi.hoisted(() => ({ insert: vi.fn(), touch: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) =>
      table === "usage_events"
        ? { insert: h.insert }
        : { update: (row: unknown) => ({ eq: (_c: string, id: string) => h.touch(row, id) }) },
  },
}));

const CALL = {
  userId: "user-1",
  keyId: "key-1",
  tool: "read_product",
  endpoint: "/api/v1/read_product",
  status: 200,
  latencyMs: 12,
  stamp: stampFromResponse(
    JSON.stringify({
      product: { title: "X" },
      confidence: 0.9,
      cost_usd: 0.0001,
      cached: true,
      request_id: "req-1",
    }),
    { url: "https://shop.example/p" },
  ),
};
const REFUSED = { error: { code: "23502" }, status: 400 };

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.resetAllMocks();
  h.insert.mockResolvedValue({ error: null, status: 201 });
  h.touch.mockResolvedValue({ error: null });
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordUsage", () => {
  it("stores one billable row with the envelope stamp and touches the key", async () => {
    expect(await recordUsage(CALL)).toBe(true);
    expect(h.insert).toHaveBeenCalledOnce();
    expect(h.insert.mock.calls[0][0]).toMatchObject({
      user_id: "user-1",
      api_key_id: "key-1",
      endpoint: "/api/v1/read_product",
      billable: true,
      cached: true,
      cost_usd: 0.0001,
      request_id: "req-1",
      domain: "shop.example",
    });
    expect(h.touch).toHaveBeenCalledWith({ last_used_at: expect.any(String) }, "key-1");
    expect(log).not.toHaveBeenCalled();
  });

  it("tries a refused row once more, and says nothing when that works", async () => {
    h.insert.mockResolvedValueOnce(REFUSED);
    expect(await recordUsage(CALL)).toBe(true);
    expect(h.insert).toHaveBeenCalledTimes(2);
    expect(log).not.toHaveBeenCalled();
  });

  it("logs a row that stays refused with its route and request id, and no account", async () => {
    h.insert.mockResolvedValue(REFUSED);
    expect(await recordUsage(CALL)).toBe(false);
    expect(h.insert).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("[usage] row not stored", {
      route: "/api/v1/read_product",
      tool: "read_product",
      request_id: "req-1",
      code: "23502",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("user-1");
  });

  it("does not repeat an insert that was never answered, which could bill twice", async () => {
    h.insert.mockResolvedValueOnce({ error: { code: "" }, status: 0 });
    expect(await recordUsage(CALL)).toBe(false);
    h.insert.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await recordUsage(CALL)).toBe(false);
    expect(h.insert).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.map((c: unknown[]) => (c[1] as { code: string }).code)).toEqual([
      "no_answer",
      "TypeError",
    ]);
  });

  it("a failed key touch does not lose the row or the answer", async () => {
    h.touch.mockRejectedValue(new Error("down"));
    expect(await recordUsage(CALL)).toBe(true);
  });
});
