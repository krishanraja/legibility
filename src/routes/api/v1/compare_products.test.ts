import { cacheReply, sampleRead } from "@/test/worker-response";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * compare_products fans out one call into N worker requests and folds the results into a
 * price comparison. Two things make it distinct from the single-read routes.
 *
 * It must degrade partially: one dead URL out of five should yield four good rows and one
 * null row, never a failed request. And its price_delta is arithmetic over untrusted
 * upstream data, so the interesting cases are the ones where prices are missing, partial,
 * or all identical.
 *
 * It also meters ONCE for N upstream calls, which is a deliberate approximation worth
 * pinning down so nobody "corrects" it into N rows and inflates the billing unit.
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

/** Build an envelope for a given url with an optional price low. */
function env(url: string, price: number | null, over: { cached?: boolean } = {}) {
  return sampleRead({ url }, { title: `T ${url}`, price, ...over });
}

/** Respond per-URL from a map; a url mapped to `null` throws, simulating a dead upstream. */
function stubPerUrl(map: Record<string, unknown | null>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: { body: string }) => {
      const { url } = JSON.parse(init.body);
      const val = map[url];
      if (val === null) throw new Error("upstream dead");
      return Response.json(val);
    }),
  );
}

async function post(body: unknown, headers: Record<string, string> = {}) {
  const mod = await import("./compare_products");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request("https://legibility.io/api/v1/compare_products", {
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

const A = "https://a.com/p";
const B = "https://b.com/p";

describe("compare_products: guards", () => {
  it("returns 503 when the worker is unconfigured", async () => {
    delete process.env.LEGIBILITY_EXTRACTOR_URL;
    expect((await post({ urls: [A, B] }, AUTH)).status).toBe(503);
  });

  it("returns 401 without a valid key", async () => {
    h.validateApiKey.mockResolvedValue(null);
    expect((await post({ urls: [A, B] })).status).toBe(401);
  });

  it("returns 400 on malformed JSON", async () => {
    expect((await post("{bad", AUTH)).status).toBe(400);
  });

  it("rejects fewer than two urls", async () => {
    expect((await post({ urls: [A] }, AUTH)).status).toBe(422);
  });

  it("rejects more than five urls, which bounds the fan-out cost", async () => {
    const many = Array.from({ length: 6 }, (_, i) => `https://x${i}.com/p`);
    expect((await post({ urls: many }, AUTH)).status).toBe(422);
  });

  it("rejects a non-array urls field", async () => {
    expect((await post({ urls: A }, AUTH)).status).toBe(422);
  });

  it("blocks on quota before fanning out", async () => {
    h.entitlementCheck.mockResolvedValue({ allowed: false, reason: "quota_exceeded" });
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect((await post({ urls: [A, B] }, AUTH)).status).toBe(402);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("compare_products: fan-out and partial failure", () => {
  it("calls the worker once per url", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
    await post({ urls: [A, B] }, AUTH);
    expect((globalThis.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(
      2,
    );
  });

  it("degrades partially: a dead upstream becomes a null row, not a failed request", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: null });
    const res = await post({ urls: [A, B] }, AUTH);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(2);
    expect(body.items[1].title).toBeNull();
    expect(body.items[1].confidence).toBe(0);
  });

  it("reports a gateway failure when every upstream call fails", async () => {
    stubPerUrl({ [A]: null, [B]: null });
    const res = await post({ urls: [A, B] }, AUTH);
    expect(res.status).toBe(502);
    expect((await res.json()).price_delta).toBeNull();
    expect(h.inserts[0]).toMatchObject({ status: 502, billable: false });
  });
});

describe("compare_products: price_delta arithmetic", () => {
  it("computes min, max and spread across the low prices", async () => {
    stubPerUrl({ [A]: env(A, 98.5), [B]: env(B, 120) });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.price_delta).toMatchObject({ min: 98.5, max: 120, spread: 21.5, currency: "USD" });
  });

  it("returns a zero spread when prices are identical", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 100) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).price_delta.spread).toBe(0);
  });

  it("is null when no item carries a price", async () => {
    stubPerUrl({ [A]: env(A, null), [B]: env(B, null) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).price_delta).toBeNull();
  });

  it("computes over the priced items only when some lack a price", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, null) });
    const d = (await (await post({ urls: [A, B] }, AUTH)).json()).price_delta;
    expect(d).toMatchObject({ min: 100, max: 100, spread: 0 });
  });

  it("keeps different variants under the same title distinguishable even on a partial result", async () => {
    const C = "https://c.example/items/3";
    function priced(url: string, low: number, sku: string, gtin: string) {
      const value = sampleRead({ url }, { title: "Rook kettle", price: low });
      Object.assign(value.product!, { sku, gtin, model: "RK" + sku, mpn: "000" + sku });
      value.product!.price!.currency = "KWD";
      Object.assign(value.field_confidence, { sku: 0.92, gtin: 0.92, model: 0.92, mpn: 0.92 });
      return value;
    }
    stubPerUrl({
      [A]: priced(A, 13.778, "15", "4006381333931"),
      [B]: priced(B, 13.779, "18", "8076800195057"),
      [C]: null,
    });
    const body = await (await post({ urls: [B, C, A] }, AUTH)).json();
    expect(body.items).toMatchObject([
      { url: B, sku: "18", model: "RK18", mpn: "00018", gtin: "8076800195057" },
      { url: C, sku: null, model: null, mpn: null, gtin: null },
      { url: A, sku: "15", model: "RK15", mpn: "00015", gtin: "4006381333931" },
    ]);
    expect(body.price_delta).toEqual({ min: 13.778, max: 13.779, spread: 0.001, currency: "KWD" });
    expect(h.inserts).toHaveLength(1);
  });

  it("avoids binary noise in a decimal spread", async () => {
    // 120.3 - 98.1 is 22.199999999999996 in IEEE 754. Returning that would look broken.
    stubPerUrl({ [A]: env(A, 98.1), [B]: env(B, 120.3) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).price_delta.spread).toBe(22.2);
  });

  it("states no reason when a delta was computed", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).price_delta_reason).toBeNull();
  });

  it("is null with a reason when nothing is priced", async () => {
    stubPerUrl({ [A]: env(A, null), [B]: env(B, null) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).price_delta_reason).toBe(
      "no_priced_item",
    );
  });

  it("refuses a spread across currencies and keeps each item's own price", async () => {
    // The same product on a US and a UK storefront. The old code returned a spread of 44 "USD",
    // treating GBP 66 as dollars.
    const gbp = env(B, 66);
    (gbp.product as { price: { currency: string } }).price.currency = "GBP";
    stubPerUrl({ [A]: env(A, 110), [B]: gbp });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.price_delta).toBeNull();
    expect(body.price_delta_reason).toBe("mixed_currencies");
    expect(body.items.map((i: { price: { currency: string } }) => i.price.currency)).toEqual([
      "USD",
      "GBP",
    ]);
  });

  it("refuses a spread when one priced item states no currency", async () => {
    const unknown = env(B, 66);
    (unknown.product as { price: { currency: string | null } }).price.currency = null;
    stubPerUrl({ [A]: env(A, 110), [B]: unknown });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.price_delta).toBeNull();
    expect(body.price_delta_reason).toBe("incomplete_comparison");
    expect(body.items[1]).toMatchObject({
      status: 502,
      error: "invalid_worker_result",
      price: null,
    });
  });
});

describe("compare_products: cost and metering", () => {
  it("sums cost across every upstream call", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).cost_usd).toBeCloseTo(0.008, 6);
  });

  it.each([
    [true, false, true],
    [false, true, true],
    [true, true, true],
    [false, false, false],
    [true, null, true],
    [null, false, false],
    [null, null, false],
  ] as const)("records one hit flag for %s and %s", async (left, right, hit) => {
    stubPerUrl({
      [A]: left === null ? null : env(A, 100, { cached: left }),
      [B]: right === null ? null : env(B, 120, { cached: right }),
    });
    const res = await post({ urls: [A, B] }, AUTH);
    const body = await res.json();
    expect(body).toMatchObject({
      cached: hit,
      partial: left === null || right === null,
      items: [{ cached: left ?? false }, { cached: right ?? false }],
    });
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({
      status: res.status,
      cost_usd: body.cost_usd,
      cached: hit,
      meta: { worker_cost_complete: left !== null && right !== null },
      billable: left !== null || right !== null,
    });
  });

  it("writes exactly ONE usage row for an N-url comparison", async () => {
    // Deliberate: the billing unit is the call, not the fan-out. Changing this to N rows
    // would silently multiply what a comparison costs a customer.
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
    await post({ urls: [A, B] }, AUTH);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ tool: "compare_products" });
  });

  it("echoes the requested urls back in the response", async () => {
    stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
    expect((await (await post({ urls: [A, B] }, AUTH)).json()).input.urls).toEqual([A, B]);
  });
});

it("never lets a failed response win the comparison, its price or its attribution", async () => {
  const { sampleRead } = await import("@/test/worker-response");
  const broken = sampleRead({ url: A }, { title: "Untrusted field", confidence: 1, price: 1 });
  const valid = sampleRead({ url: B }, { confidence: 0.87, price: 100 });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(broken, { status: 503 }))
      .mockResolvedValueOnce(Response.json(valid)),
  );
  const response = await post({ urls: [A, B] }, AUTH);
  const data = await response.json();
  expect(response.status).toBe(200);
  expect(JSON.stringify(data)).not.toContain("Untrusted field");
  expect(data.items[0]).toMatchObject({ price: null, status: 502, error: "upstream_unavailable" });
  expect(data.items[1].price.low).toBe(100);
  expect(data.price_delta).toBeNull();
  expect(data.price_delta_reason).toBe("incomplete_comparison");
  expect(h.inserts[0]).toMatchObject({
    domain: "b.com",
    cost_usd: 0.004,
    confidence: 0.87,
    billable: true,
  });
});

it("records the strongest real product whether a miss comes first or last", async () => {
  const missing = { ...sampleRead({ url: A }, { confidence: 0.4 }), product: null };
  const valid = sampleRead({ url: B }, { confidence: 0.8 });
  stubPerUrl({ [A]: missing, [B]: valid });
  for (const urls of [
    [A, B],
    [B, A],
  ]) {
    const res = await post({ urls }, AUTH);
    expect(res.status).toBe(200);
    expect(h.inserts.at(-1)).toMatchObject({ billable: true, domain: "b.com", confidence: 0.8 });
  }
  stubPerUrl({ [A]: sampleRead({ url: A }, { confidence: 0.7 }), [B]: valid });
  await post({ urls: [A, B] }, AUTH);
  expect(h.inserts.at(-1)).toMatchObject({ billable: true, domain: "b.com", confidence: 0.8 });
});

it("does not fan out if another read is using the last allowance", async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const guard = vi.spyOn(supabaseAdmin, "rpc").mockResolvedValueOnce({
    data: { state: "busy" },
    error: null,
    status: 200,
    statusText: "OK",
    count: null,
  } as never);
  const spy = vi.fn();
  vi.stubGlobal("fetch", spy);
  try {
    const res = await post({ urls: [A, B] }, AUTH);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(spy).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(0);
  } finally {
    guard.mockRestore();
  }
});
it("does not return the comparison if usage could not be confirmed", async () => {
  stubPerUrl({ [A]: env(A, 100), [B]: env(B, 120) });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const guard = vi.spyOn(supabaseAdmin, "from").mockImplementation(() => {
    throw Error("outage");
  });
  try {
    const res = await post({ urls: [A, B] }, AUTH);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe("usage_unconfirmed");
    expect(body.items).toBeUndefined();
  } finally {
    guard.mockRestore();
  }
});

describe("compare_products: what the spread represents", () => {
  it("pairs each priced URL with its verified source, time, field support and cost", async () => {
    const cached = env(A, 11, { cached: true });
    const fresh = env(B, 11);
    stubPerUrl({ [A]: cached, [B]: fresh });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.priced_url_count).toBe(2);
    expect(body.price_delta.spread).toBe(0);
    for (const [i, e] of [cached, fresh].entries()) {
      expect(body.items[i]).toMatchObject({
        as_of: e.as_of,
        cached: e.cached,
        cost_usd: e.cost_usd,
        field_confidence: e.field_confidence,
        calibration_version: e.calibration_version,
      });
      expect(body.items[i].sources).toEqual([
        { method: e.method, url: [A, B][i], fetched_at: e.as_of },
      ]);
    }
    expect(body.cost_usd).toBeCloseTo(0.0042, 6);
    expect(h.inserts).toHaveLength(1);
  });

  it("counts a priced URL once when another input has no price", async () => {
    stubPerUrl({ [A]: env(A, 11), [B]: env(B, null) });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.priced_url_count).toBe(1);
    expect(body.price_delta.spread).toBe(0);
  });

  it("does not present missing evidence as a free extraction", async () => {
    stubPerUrl({ [A]: env(A, null), [B]: null });
    const body = await (await post({ urls: [A, B] }, AUTH)).json();
    expect(body.priced_url_count).toBe(0);
    expect(body.items[1]).toMatchObject({
      cost_usd: null,
      field_confidence: null,
      calibration_version: null,
    });
  });
});

it("holds unverified offers without billing a failed comparison or claiming a price difference", async () => {
  vi.stubEnv("LEGIBILITY_HOLD_PRICED_RESULTS", "true");
  try {
    stubPerUrl({ [A]: env(A, 12), [B]: env(B, 20, { cached: true }) });
    const rejected = await post({ urls: [A, B] }, AUTH);
    expect(rejected.status).toBe(502);
    expect(await rejected.json()).toMatchObject({
      error: "offer_unverified",
      price_delta: null,
      priced_url_count: 0,
      items: [
        { error: "offer_unverified", price: null, title: null },
        { error: "offer_unverified", price: null, title: null },
      ],
    });
    expect(h.inserts).toMatchObject([{ status: 502, billable: false, product_returned: null }]);
    stubPerUrl({ [A]: env(A, 12), [B]: env(B, null) });
    const partial = await post({ urls: [A, B] }, AUTH);
    expect(partial.status).toBe(200);
    expect(await partial.json()).toMatchObject({
      partial: true,
      price_delta: null,
      priced_url_count: 0,
      items: [
        { status: 502, error: "offer_unverified", price: null },
        { status: 200, price: null, title: `T ${B}` },
      ],
    });
    expect(h.inserts[1]).toMatchObject({ status: 200, billable: true, product_returned: true });
  } finally {
    vi.unstubAllEnvs();
  }
});
