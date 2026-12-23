import { beforeEach, describe, expect, it, vi } from "vitest";

import { assessResponse } from "./meter";
import { sampleRead } from "@/test/worker-response";
import { recordUsage } from "./usage";

const h = vi.hoisted(() => ({ insert: vi.fn(), readback: vi.fn(), touch: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) =>
      table === "usage_events"
        ? {
            insert: (row: unknown) => ({ select: () => ({ single: () => h.insert(row) }) }),
            select: () => ({ eq: () => ({ maybeSingle: h.readback }) }),
          }
        : { update: (row: unknown) => ({ eq: (_c: string, id: string) => h.touch(row, id) }) },
  },
}));

const CALL = {
  deliveryId: "7ea1a18e-73c6-4c05-8b3d-a21b727557ad",
  userId: "user-1",
  keyId: "key-1",
  tool: "read_product",
  endpoint: "/api/v1/read_product",
  status: 200,
  latencyMs: 12,
  stamp: assessResponse(
    JSON.stringify(sampleRead({ url: "https://shop.example/p" }, { cached: true })),
    { url: "https://shop.example/p" },
  ).stamp,
};
const REFUSED = { error: { code: "23502" }, status: 400 };

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.resetAllMocks();
  h.insert.mockImplementation(async (data: unknown) => ({ error: null, data, status: 201 }));
  h.readback.mockResolvedValue({ error: null, data: null, status: 200 });
  h.touch.mockResolvedValue({ error: null });
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordUsage", () => {
  it("retains delivered comparison references only on success", async () => {
    const references = [{ request_id: "req_abc", legibility_id: CALL.stamp.legibility_id }];
    for (const status of [200, 502]) {
      const call = { ...CALL, status, tool: "compare_products", references };
      expect(await recordUsage(call)).toBe(true);
      const row = h.insert.mock.calls.at(-1)?.[0];
      expect(row.meta).toEqual({
        worker_cost_complete: true,
        ...(status === 200 ? { reads: references, legibility_id: CALL.stamp.legibility_id } : {}),
      });
    }
  });
  it("stores one billable row with the envelope stamp and touches the key", async () => {
    expect(await recordUsage(CALL)).toBe(true);
    expect(h.insert).toHaveBeenCalledOnce();
    expect(h.insert.mock.calls[0][0]).toMatchObject({
      user_id: "user-1",
      api_key_id: "key-1",
      endpoint: "/api/v1/read_product",
      billable: true,
      cached: true,
      cost_usd: 0.0002,
      request_id: "req_abc",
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
    expect(log).toHaveBeenCalledWith("[usage] receipt unconfirmed", {
      route: "/api/v1/read_product",
      tool: "read_product",
      request_id: "req_abc",
      code: "23502",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("user-1");
  });

  it("an unanswered insert is reconciled before a second attempt", async () => {
    const data = {
      delivery_id: CALL.deliveryId,
      status: 200,
      billable: true,
      envelope_hash: CALL.stamp.envelope_hash,
    };
    h.insert.mockResolvedValueOnce({ error: { code: "" }, status: 502 });
    h.readback.mockResolvedValueOnce({ error: null, data, status: 200 });
    expect(await recordUsage(CALL)).toBe(true);
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.readback).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
  });
  it("retries only under the original ID, including a lost reply and readback failure", async () => {
    h.insert.mockRejectedValueOnce(new Error("connection reset"));
    h.readback.mockRejectedValueOnce(new TypeError("outage"));
    expect(await recordUsage(CALL)).toBe(true);
    expect(h.insert).toHaveBeenCalledTimes(2);
    expect(h.insert.mock.calls[0]).toEqual(h.insert.mock.calls[1]);
    expect(log).not.toHaveBeenCalled();
  });
  it.each(["P0101", "P0102", "P0103", "P0104"])(
    "does not retry a definitive transaction refusal %s",
    async (code) => {
      h.insert.mockResolvedValueOnce({ error: { code }, status: 400 });
      expect(await recordUsage(CALL)).toBe(false);
      expect(h.insert).toHaveBeenCalledOnce();
    },
  );
  it("rejects a partial or mismatched success even on a 201", async () => {
    h.insert.mockResolvedValue({
      error: null,
      status: 201,
      data: {
        delivery_id: CALL.deliveryId,
        billable: true,
        status: 200,
        envelope_hash: "incorrect",
      },
    });
    h.readback.mockResolvedValue({
      error: null,
      status: 200,
      data: { delivery_id: CALL.deliveryId, billable: false },
    });
    expect(await recordUsage(CALL)).toBe(false);
    expect(log).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ code: "no_receipt" }),
    );
  });
  it("does not accept a matching body with a partial or provisional response status", async () => {
    const data = {
      delivery_id: CALL.deliveryId,
      status: 200,
      billable: true,
      envelope_hash: CALL.stamp.envelope_hash,
    };
    h.insert.mockResolvedValue({ error: null, data, status: 202 });
    h.readback.mockResolvedValue({ error: null, data, status: 206 });
    expect(await recordUsage(CALL)).toBe(false);
  });
  it("records only safe error codes when receipt replies are unusable", async () => {
    h.insert.mockResolvedValue({ error: { code: "private detail" }, status: 500 });
    expect(await recordUsage(CALL)).toBe(false);
    expect(log).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ code: "unknown" }),
    );
  });
  it("a failed key touch does not lose the row or the answer", async () => {
    h.touch.mockRejectedValue(new Error("down"));
    expect(await recordUsage(CALL)).toBe(true);
  });
});

it("never counts or bills a failed worker response even if the body resembles a trusted product", async () => {
  expect(await recordUsage({ ...CALL, status: 503 })).toBe(true);
  expect(h.insert.mock.calls[0][0]).toMatchObject({
    status: 503,
    request_id: null,
    method: null,
    confidence: null,
    calibration_version: null,
    product_returned: null,
    billable: false,
    envelope_hash: CALL.stamp.envelope_hash,
  });
});
