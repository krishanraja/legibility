import { cacheReply, sampleRead, sampleCode } from "@/test/worker-response";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * brief_product is the only route that accepts all three input kinds, and the only one that
 * returns generated prose alongside the typed object. composeBrief itself is tested directly
 * in src/lib/api/brief.test.ts, so what matters here is the route contract: exactly one
 * input, the brief always present even on a null read, and the input echoed back.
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

const TRUSTED = JSON.stringify(sampleRead(sampleCode));
function stubWorker(text: string, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(text, { status, headers: { "content-type": "application/json" } }),
    ),
  );
}

async function post(body: unknown, headers: Record<string, string> = {}) {
  const mod = await import("./brief_product");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request("https://legibility.io/api/v1/brief_product", {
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

describe("brief_product: guards", () => {
  it("returns 503 when the worker is unconfigured", async () => {
    delete process.env.LEGIBILITY_EXTRACTOR_URL;
    expect((await post(sampleCode, AUTH)).status).toBe(503);
  });

  it("returns 401 without a valid key", async () => {
    h.validateApiKey.mockResolvedValue(null);
    expect((await post(sampleCode)).status).toBe(401);
  });

  it("returns 429 when rate limited", async () => {
    h.rateCheck.mockResolvedValue({ allowed: false, limit: 60, used: 61, reset: 5 });
    expect((await post(sampleCode, AUTH)).status).toBe(429);
  });

  it("returns 402 when quota is exhausted, without calling the worker", async () => {
    h.entitlementCheck.mockResolvedValue({ allowed: false, reason: "quota_exceeded" });
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect((await post(sampleCode, AUTH)).status).toBe(402);
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns 400 on malformed JSON", async () => {
    expect((await post("{bad", AUTH)).status).toBe(400);
  });
});

describe("brief_product: exactly one input", () => {
  it.each(["url", "gtin", "name"])("accepts %s on its own", async (key) => {
    const input =
      key === "url"
        ? { url: "https://a.com/p" }
        : key === "name"
          ? { name: "Wool Runner" }
          : sampleCode;
    stubWorker(JSON.stringify(sampleRead(input)));
    const res = await post(input, AUTH);
    expect(res.status).toBe(200);
  });

  it("rejects none of the three", async () => {
    expect((await post({}, AUTH)).status).toBe(422);
  });

  it("rejects two of the three", async () => {
    expect((await post({ gtin: "1", name: "thing" }, AUTH)).status).toBe(422);
  });

  it("rejects all three", async () => {
    expect((await post({ url: "https://a.com/p", gtin: "1", name: "x" }, AUTH)).status).toBe(422);
  });

  it("treats an empty string as not provided", async () => {
    expect((await post({ gtin: "" }, AUTH)).status).toBe(422);
  });

  it("echoes back the single input that was used", async () => {
    stubWorker(TRUSTED);
    const body = await (await post({ gtin: "8076800195057" }, AUTH)).json();
    expect(body.input).toEqual({ gtin: "8076800195057" });
  });
});

describe("brief_product: the brief itself", () => {
  it("returns a brief alongside the typed product", async () => {
    stubWorker(TRUSTED);
    const body = await (await post(sampleCode, AUTH)).json();
    expect(body.brief).toContain("Wool Runner by Allbirds.");
    expect(body.brief).toContain("Overall confidence 0.92");
    expect(body.product.title).toBe("Wool Runner");
  });

  it("still returns a brief when nothing was found, rather than omitting the field", async () => {
    // An agent parsing the response must not have to handle a missing key on the sad path.
    stubWorker(
      JSON.stringify({
        ...sampleRead(sampleCode),
        legibility_id: null,
        product: null,
        confidence: 0.1,
      }),
    );
    const body = await (await post(sampleCode, AUTH)).json();
    expect(body.product).toBeNull();
    expect(body.brief).toBe("No confident product data was found for this query.");
  });

  it("rejects a bare envelope instead of inventing a result", async () => {
    stubWorker(JSON.stringify({ product: null }));
    const res = await post(sampleCode, AUTH);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("invalid_worker_result");
    expect(h.inserts[0]).toMatchObject({ billable: false, status: 502, confidence: null });
  });
});

describe("brief_product: metering", () => {
  it("meters the call under its own tool name", async () => {
    stubWorker(TRUSTED);
    await post(sampleCode, AUTH);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({
      tool: "brief_product",
      endpoint: "/api/v1/brief_product",
    });
  });

  it("still meters a null read", async () => {
    stubWorker(
      JSON.stringify({
        ...sampleRead(sampleCode),
        legibility_id: null,
        product: null,
        confidence: 0.1,
      }),
    );
    await post(sampleCode, AUTH);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ billable: false });
  });
});

it("withholds the brief on a failed response even with a product-shaped diagnostic", async () => {
  stubWorker(TRUSTED, 503);
  const response = await post({ gtin: "8076800195057" }, AUTH);
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("Wool Runner");
  expect(h.inserts[0]).toMatchObject({ status: 502, billable: false });
});
