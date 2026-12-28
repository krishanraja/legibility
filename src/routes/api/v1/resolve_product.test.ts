import { cacheReply, sampleRead } from "@/test/worker-response";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * resolve_product takes a fuzzy product name rather than an identifier. It is the only
 * tool whose input is free text, so the guard that matters is the minimum-length check:
 * a one-character query would fan out into a neural search that costs real money and
 * returns noise.
 *
 * It is also documented as synchronous. An earlier draft of the docs described a job id
 * and a polling endpoint that were never built, so the shape of the success response is
 * worth pinning down.
 */

const h = vi.hoisted(() => ({
  validateApiKey: vi.fn(),
  rateCheck: vi.fn(),
  entitlementCheck: vi.fn(),
  inserts: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/api/permitted-page", () => ({
  assertPermitted: vi.fn(),
  RobotsDisallowedError: class extends Error {},
}));

vi.mock("@/integrations/supabase/api-keys.server", () => ({ validateApiKey: h.validateApiKey }));
vi.mock("@/integrations/supabase/rate-limit.server", () => ({
  rateCheck: h.rateCheck,
  rateHeaders: () => ({ "x-ratelimit-limit": "60" }),
}));
vi.mock("@/integrations/supabase/entitlement.server", () => ({
  entitlementCheck: h.entitlementCheck,
  quotaBlockedBody: () => ({ error: "quota_exceeded" }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: Record<string, unknown>) =>
      ["verify_product_cache", "verify_product_source"].includes(name)
        ? cacheReply(args)
        : name === "reserve_product_read"
          ? {
              status: 200,
              error: null,
              data: { state: "reserved", delivery_id: args._delivery_id },
            }
          : Promise.reject(new Error("Unexpected RPC")),
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        if (table === "usage_events") h.inserts.push(row);
        return {
          select: () => ({ single: async () => ({ error: null, status: 201, data: row }) }),
        };
      },
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
    }),
  },
}));

const AUTH = { authorization: "Bearer lgk_valid" };
const ENVELOPE = JSON.stringify(
  sampleRead({ name: "Sony WH-1000XM5" }, { title: "Sony WH-1000XM5" }),
);

function stubWorker(text: string, status = 200, headers: Record<string, string> = {}) {
  const calls: Array<{ body: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: { body: string }) => {
      calls.push({ body: init.body });
      return new Response(text, {
        status,
        headers: { "content-type": "application/json", ...headers },
      });
    }),
  );
  return calls;
}

async function post(body: unknown, headers: Record<string, string> = {}) {
  const mod = await import("./resolve_product");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request("https://legibility.io/api/v1/resolve_product", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  h.inserts.length = 0;
  process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
  process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token";
  h.validateApiKey.mockResolvedValue({ userId: "user-1", keyId: "key-1" });
  h.rateCheck.mockResolvedValue({ allowed: true, limit: 60, used: 1, reset: 60 });
  h.entitlementCheck.mockResolvedValue({ allowed: true });
});

describe("resolve_product: guards", () => {
  it("returns 503 when the worker is unconfigured", async () => {
    delete process.env.LEGIBILITY_EXTRACTOR_URL;
    expect((await post({ name: "Sony WH-1000XM5" }, AUTH)).status).toBe(503);
  });

  it("returns 401 without a valid key", async () => {
    h.validateApiKey.mockResolvedValue(null);
    expect((await post({ name: "Sony WH-1000XM5" })).status).toBe(401);
  });

  it("returns 429 when rate limited", async () => {
    h.rateCheck.mockResolvedValue({ allowed: false, limit: 60, used: 61, reset: 9 });
    expect((await post({ name: "Sony" }, AUTH)).status).toBe(429);
  });

  it("returns 402 on exhausted quota without calling the worker", async () => {
    h.entitlementCheck.mockResolvedValue({ allowed: false, reason: "quota_exceeded" });
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect((await post({ name: "Sony" }, AUTH)).status).toBe(402);
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns 400 on malformed JSON", async () => {
    expect((await post("{bad", AUTH)).status).toBe(400);
  });
});

describe("resolve_product: the free-text guard", () => {
  it("rejects a missing name", async () => {
    expect((await post({}, AUTH)).status).toBe(422);
  });

  it("rejects a non-string name", async () => {
    expect((await post({ name: 42 }, AUTH)).status).toBe(422);
  });

  it("rejects a single character, which would buy noise from a neural search", async () => {
    expect((await post({ name: "a" }, AUTH)).status).toBe(422);
  });

  it("rejects whitespace that only looks like a query", async () => {
    expect((await post({ name: "   " }, AUTH)).status).toBe(422);
  });

  it("accepts the two-character minimum", async () => {
    stubWorker(JSON.stringify(sampleRead({ name: "XM" }, { title: "XM headphones" })));
    expect((await post({ name: "XM" }, AUTH)).status).toBe(200);
  });

  it("trims before forwarding, so padding cannot smuggle a short query through", async () => {
    const calls = stubWorker(ENVELOPE);
    await post({ name: "  Sony WH-1000XM5  " }, AUTH);
    expect(JSON.parse(calls[0].body).name).toBe("Sony WH-1000XM5");
  });

  it("does not call the worker for a rejected query", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    await post({ name: "a" }, AUTH);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("resolve_product: response and metering", () => {
  it("returns the resolved product synchronously, with no job id", async () => {
    // The docs once described an async job id and a polling endpoint. Neither was built,
    // and this asserts the response is the answer itself.
    stubWorker(ENVELOPE);
    const body = await (await post({ name: "Sony WH-1000XM5" }, AUTH)).json();
    expect(body.product.title).toBe("Sony WH-1000XM5");
    expect(body).not.toHaveProperty("job_id");
    expect(body).not.toHaveProperty("id");
  });

  it("meters under its own tool name with the name: domain sentinel", async () => {
    stubWorker(ENVELOPE);
    await post({ name: "Sony WH-1000XM5" }, AUTH);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ tool: "resolve_product", domain: "name:" });
  });

  it.each([
    "XM",
    "Allbirds kettle 500 ml",
    "Silk dress",
    "Allbirds kettle XG-500",
    "Allbirds dish soap 2 L",
    "Allbirds kettle PB-550",
    "Allbirds dish soap XG-550",
  ])("withholds a contradictory or unrelated %s before recording a trusted read", async (name) => {
    const read = sampleRead({ name }, { title: "Allbirds kettle 2 L XG-550", price: 49 });
    stubWorker(JSON.stringify(read));
    const res = await post({ name }, AUTH);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe("invalid_worker_result");
    expect(body.message).toMatch(/read_product.*product URL or barcode.*No trusted read/);
    expect(body).not.toHaveProperty("product");
    expect(JSON.stringify(body)).not.toContain("XG-550");
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({
      tool: "resolve_product",
      status: 502,
      cost_usd: read.cost_usd,
      cached: false,
      billable: false,
      product_returned: null,
      method: null,
      confidence: null,
      request_id: null,
      meta: { worker_cost_complete: true },
    });
  });

  it("meters a null resolve as non-billable", async () => {
    stubWorker(
      JSON.stringify({
        ...sampleRead({ name: "something obscure" }),
        product: null,
        confidence: 0.2,
      }),
    );
    await post({ name: "something obscure" }, AUTH);
    expect(h.inserts[0]).toMatchObject({ billable: false });
  });

  describe("when the search did not answer", () => {
    const name = "Sony WH-1000XM5";
    // What the worker sends when no candidate came back, whatever the cause.
    const none = JSON.stringify({
      ...sampleRead({ name }),
      product: null,
      field_confidence: {},
      confidence: 0,
      method: "render",
      sources: [],
      cost_usd: 0.005,
      calibration_version: null,
      legibility_id: null,
    });

    it.each(["not_configured", "out_of_credit", "timeout", "http_418", "a <new> value"])(
      "says so instead of reporting a miss, and counts no trusted read (%s)",
      async (fault) => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const calls = stubWorker(none, 200, { "x-legibility-search": fault });
        const res = await post({ name }, AUTH);
        const body = await res.json();
        expect(res.status).toBe(502);
        expect(body.error).toBe("search_unavailable");
        expect(body.message).toMatch(/did not answer.*do not know whether this product exists/);
        expect(body).not.toHaveProperty("product");
        expect(JSON.stringify(body)).not.toContain(fault);
        expect(calls).toHaveLength(1);
        expect(h.inserts).toHaveLength(1);
        expect(h.inserts[0]).toMatchObject({
          status: 502,
          billable: false,
          product_returned: null,
          cost_usd: 0.005,
          meta: { worker_cost_complete: true },
        });
        expect(log.mock.calls).toEqual([
          ["[product] search failed", fault.includes("<") ? "other" : fault],
        ]);
        log.mockRestore();
      },
    );

    it("keeps an empty answer without the header as a miss", async () => {
      stubWorker(none);
      const res = await post({ name }, AUTH);
      expect(res.status).toBe(200);
      expect((await res.json()).product).toBeNull();
      expect(h.inserts[0]).toMatchObject({ status: 200, billable: false, product_returned: false });
    });

    it("never withholds a product that was found", async () => {
      stubWorker(ENVELOPE, 200, { "x-legibility-search": "timeout" });
      const res = await post({ name }, AUTH);
      expect(res.status).toBe(200);
      expect((await res.json()).product.title).toBe(name);
    });
  });

  it("returns 502 and still meters when the worker is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("timeout");
      }),
    );
    const res = await post({ name: "Sony WH-1000XM5" }, AUTH);
    expect(res.status).toBe(502);
    expect(h.inserts).toHaveLength(1);
  });
});
