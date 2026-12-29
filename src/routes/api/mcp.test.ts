import { generateKeyPairSync } from "node:crypto";
import { cacheReply, sampleRead, sampleCode } from "@/test/worker-response";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LookupUnavailable } from "@/lib/api/unavailable";

/**
 * MCP endpoint: JSON-RPC 2.0 conformance plus the x402 paywall.
 *
 * Two things make this worth testing carefully. First, it is hand-rolled JSON-RPC rather
 * than the SDK, so protocol conformance is our responsibility: a client that cannot parse
 * `initialize` never gets as far as reporting a useful error. Second, it is the only route
 * where an unauthenticated caller can legitimately proceed, by paying. Getting that branch
 * wrong either gives work away or rejects valid payment.
 *
 * The ordering rules under test: request shape is validated BEFORE any charge, and a payment is
 * verified before the read but taken only after it, once there is a trusted product to hand over.
 */

const PAYEE = `0x${"a1".repeat(20)}`;

const h = vi.hoisted(() => ({
  paymentLimit: vi.fn<import("@/lib/api/rate-limit").Limiter["take"]>(),
  reserve: vi.fn(
    async (
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: unknown; status?: number }> => ({
      error: null,
      data: { state: "reserved", delivery_id: args._delivery_id },
    }),
  ),
  lostUsage: false,
  usageReadback: vi.fn(),
  validateApiKey: vi.fn(),
  recordKeyClient: vi.fn(),
  rateCheck: vi.fn(),
  entitlementCheck: vi.fn(),
  sealRead: vi.fn(),
  verifyPayment: vi.fn(),
  settlePayment: vi.fn(),
  rpc: vi.fn(
    async (
      name: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: unknown; status?: number }> => ({
      data:
        name === "begin_x402_settlement"
          ? { state: "reserved", id: args._attempt_id }
          : name === "record_x402_settlement"
            ? "recorded"
            : null,
      error: null,
    }),
  ),
  inserts: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/api/seal.server", () => ({ sealRead: h.sealRead }));

vi.mock("@/lib/api/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/rate-limit")>();
  return {
    ...actual,
    createLimiter(...args: Parameters<typeof actual.createLimiter>) {
      const limiter = actual.createLimiter(...args);
      return { ...limiter, take: h.paymentLimit.mockImplementation(limiter.take) };
    },
  };
});

vi.mock("@/lib/api/permitted-page", () => ({
  assertPermitted: vi.fn(),
  RobotsDisallowedError: class extends Error {},
}));

vi.mock("@/integrations/supabase/api-keys.server", () => ({
  validateApiKey: h.validateApiKey,
  recordKeyClient: h.recordKeyClient,
}));

vi.mock("@/integrations/supabase/rate-limit.server", () => ({
  rateCheck: h.rateCheck,
  rateHeaders: () => ({ "x-ratelimit-limit": "60" }),
}));

vi.mock("@/integrations/supabase/entitlement.server", () => ({
  entitlementCheck: h.entitlementCheck,
  quotaBlockedBody: () => ({ error: "quota_exceeded" }),
}));

vi.mock("@/lib/api/x402.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/x402.server")>();
  return { ...actual, verifyPayment: h.verifyPayment, settlePayment: h.settlePayment };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: Record<string, unknown>) =>
      ["verify_product_cache", "verify_product_source"].includes(name)
        ? cacheReply(args)
        : name === "reserve_product_read"
          ? { status: 200, ...(await h.reserve(args)) }
          : { status: 200, ...(await h.rpc(name, args)) },
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        if (table === "usage_events") h.inserts.push(row);
        if (h.lostUsage) throw new Error("private connection failure");
        return {
          select: () => ({ single: async () => ({ error: null, status: 201, data: row }) }),
        };
      },
      select: () => ({ eq: () => ({ maybeSingle: h.usageReadback }) }),
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
    }),
  },
}));

const PRINCIPAL = { userId: "user-1", keyId: "key-1" };
const AUTH = { authorization: "Bearer lgk_valid" };

async function call(body: unknown, headers: Record<string, string> = {}, method = "POST") {
  const mod = await import("./mcp");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  const request = new Request("https://legibility.io/api/mcp", {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
  return handlers[method]({ request });
}

function stubWorker(bodyText: string, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(bodyText, { status, headers: { "content-type": "application/json" } }),
    ),
  );
}

const ENVELOPE = JSON.stringify(sampleRead(sampleCode));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  h.inserts.length = 0;
  h.lostUsage = false;
  process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
  process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token";
  h.validateApiKey.mockResolvedValue(PRINCIPAL);
  h.rateCheck.mockResolvedValue({ allowed: true, limit: 60, used: 1, reset: 60 });
  h.entitlementCheck.mockResolvedValue({ allowed: true });
  h.verifyPayment.mockResolvedValue({ ok: true });
  h.settlePayment.mockResolvedValue({ ok: true, settleHeader: "c2V0dGxlZA==" });
  process.env.X402_RECIPIENT = PAYEE;
});

describe("MCP: JSON-RPC conformance", () => {
  it("returns -32700 on an unparseable body", async () => {
    const body = await (await call("{not json")).json();
    expect(body.error.code).toBe(-32700);
    expect(body.jsonrpc).toBe("2.0");
  });

  it("answers initialize with capabilities and serverInfo", async () => {
    const body = await (await call({ jsonrpc: "2.0", id: 1, method: "initialize" })).json();
    expect(body.id).toBe(1);
    expect(body.result.serverInfo.name).toBe("legibility-mcp");
    expect(body.result.capabilities).toHaveProperty("tools");
  });

  it("honours the previously supported protocolVersion", async () => {
    const body = await (
      await call({
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26" },
      })
    ).json();
    expect(body.result.protocolVersion).toBe("2025-03-26");
  });

  it("answers ping with an empty result", async () => {
    const body = await (await call({ id: 7, method: "ping" })).json();
    expect(body.result).toEqual({});
    expect(body.id).toBe(7);
  });

  it("returns 202 with no body for the initialized notification", async () => {
    const res = await call({ method: "notifications/initialized" });
    expect(res.status).toBe(202);
  });

  it("accepts the bare initialized alias too", async () => {
    expect((await call({ method: "initialized" })).status).toBe(202);
  });

  it("lists exactly the tools that are actually wired to MCP", async () => {
    const body = await (await call({ id: 2, method: "tools/list" })).json();
    const names = body.result.tools.map((t: { name: string }) => t.name);
    // compare_products and brief_product are REST-only. Listing them here would make the
    // server advertise capabilities it does not have.
    expect(names).toEqual([
      "dispute_check",
      "get_evidence",
      "read_product",
      "resolve_product",
      "can_buy",
    ]);
  });

  it("gives every listed tool an inputSchema, which clients require", async () => {
    const body = await (await call({ id: 2, method: "tools/list" })).json();
    for (const t of body.result.tools) {
      expect(t.inputSchema).toBeTruthy();
      expect(t.description).toBeTruthy();
    }
  });

  it("returns -32601 for an unknown method", async () => {
    const body = await (await call({ id: 3, method: "resources/list" })).json();
    expect(body.error.code).toBe(-32601);
  });

  it("nulls the id when the client omitted it, rather than dropping the field", async () => {
    const body = await (await call({ method: "ping" })).json();
    expect(body).toHaveProperty("id", null);
  });

  it("rejects GET with 405 and an Allow header", async () => {
    const res = await call(null, {}, "GET");
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });
});

describe("MCP: where our shopper stopped at a shop", () => {
  const ask = (args: object, ip = "198.51.100.40") =>
    call(
      { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "can_buy", arguments: args } },
      { "x-forwarded-for": ip },
    );
  const names = async () =>
    (await (await call({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json()).result.tools.map(
      (tool: { name: string }) => tool.name,
    );
  afterEach(() => vi.unstubAllEnvs());

  it("is not offered or answered once its switch is set to off", async () => {
    vi.stubEnv("LEGIBILITY_VISITS", "off");
    expect(await names()).not.toContain("can_buy");
    expect((await (await ask({ shop: "shop.example" })).json()).error).toBeTruthy();
  });

  it("answers without a key, with no setting to turn, and says when a shop was never visited", async () => {
    expect(await names()).toEqual([
      "dispute_check",
      "get_evidence",
      "read_product",
      "resolve_product",
      "can_buy",
    ]);
    h.rpc.mockResolvedValueOnce({ status: 200, data: [], error: null });
    const { result } = await (await ask({ shop: "https://www.shop.example/p/1" })).json();
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      shop: "shop.example",
      visited: false,
      can_buy: "not_known",
    });
  });

  it("marks a question it cannot make out, waits when the lookup fails, and slows a hurried caller", async () => {
    vi.stubEnv("LEGIBILITY_VISITS", "on");
    expect((await (await ask({ shop: "localhost" })).json()).result.isError).toBe(true);
    h.rpc.mockResolvedValueOnce({ status: 500, data: null, error: { code: "57014" } });
    expect((await ask({ shop: "shop.example" })).status).toBe(503);
    h.paymentLimit.mockReturnValueOnce({ reason: "rate", seconds: 9 });
    const slow = await ask({ shop: "shop.example" });
    expect(slow.status).toBe(429);
    expect(slow.headers.get("retry-after")).toBe("9");
  });
});

describe("MCP: the free evidence tools", () => {
  it("checks a page and reads a pack without a key", async () => {
    const bad = await call({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "dispute_check", arguments: { url: "https://localhost/lamp" } },
    });
    expect((await bad.json()).result.isError).toBe(true);
    const missing = await call({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "get_evidence", arguments: { id: "no" } },
    });
    expect(JSON.parse((await missing.json()).result.content[0].text)).toMatchObject({
      error: "invalid_request",
    });
  });
});

describe("MCP: the free sale answer", () => {
  const ask = (args: object, ip = "198.51.100.20") =>
    call(
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "check_sale", arguments: args },
      },
      { "x-forwarded-for": ip },
    );
  const names = async () =>
    (await (await call({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json()).result.tools.map(
      (tool: { name: string }) => tool.name,
    );
  const url = "https://shop.example/lamp";
  afterEach(() => vi.unstubAllEnvs());

  it("is not offered or answered while its switch is off", async () => {
    expect(await names()).not.toContain("check_sale");
    expect((await (await ask({ url })).json()).error).toBeTruthy();
  });

  it("answers without a key once it is on", async () => {
    vi.stubEnv("LEGIBILITY_SALE_ANSWER", "on");
    expect(await names()).toContain("check_sale");
    h.rpc.mockResolvedValueOnce({ status: 200, data: [], error: null });
    const { result } = await (await ask({ url })).json();
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toMatchObject({ page: url, days_held: 0 });
    expect(h.validateApiKey).not.toHaveBeenCalled();
    expect((await (await ask({ url: "nonsense" })).json()).result.isError).toBe(true);
  });

  it("slows a caller down, and says when it could not look", async () => {
    vi.stubEnv("LEGIBILITY_SALE_ANSWER", "on");
    h.paymentLimit.mockReturnValueOnce({ reason: "rate", seconds: 9 });
    const slow = await ask({ url });
    expect(slow.status).toBe(429);
    expect(slow.headers.get("retry-after")).toBe("9");
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.rpc.mockResolvedValueOnce({ status: 500, data: null, error: {} });
    expect((await ask({ url })).status).toBe(503);
  });
});

describe("MCP: the two deal checks", () => {
  const ask = (name: string, args: object) =>
    call({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
  const listed = async () =>
    (await (await call({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json()).result.tools.map(
      (tool: { name: string }) => tool.name,
    );
  const lines = [{ line: "a", unit: "calls", currency: "USD", rate: 2, decides: "seller" }];
  const open = () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const key = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
    vi.stubEnv("LEGIBILITY_SIGNING_KEY", key);
    vi.stubEnv("LEGIBILITY_DEALS", "on");
  };
  afterEach(() => vi.unstubAllEnvs());

  it("are not offered or answered while the switch is off, or with nothing to sign with", async () => {
    expect((await (await ask("check_terms", { lines })).json()).error.code).toBe(-32602);
    vi.stubEnv("LEGIBILITY_DEALS", "on");
    expect(await listed()).toEqual([
      "dispute_check",
      "get_evidence",
      "read_product",
      "resolve_product",
      "can_buy",
    ]);
    expect((await (await ask("check_deal", {})).json()).error.code).toBe(-32602);
  });

  it("are what the server is for once open, and answer in words and in data", async () => {
    open();
    expect(await listed()).toEqual(["check_terms", "check_deal"]);
    const said = await (await call({ jsonrpc: "2.0", id: 2, method: "server/discover" })).json();
    expect(said.result.instructions).toContain("check_terms");
    const { result } = await (await ask("check_terms", { lines })).json();
    expect(result.structuredContent).toMatchObject({
      status: "open",
      given_at: expect.any(String),
    });
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
    const period = { start: "2026-11-01T00:00:00Z", end: "2026-12-01T00:00:00Z" };
    const deal = await ask("check_deal", {
      terms: result.structuredContent.terms,
      reports: { period, lines: [{ line: "a", seller: { units: 3, final: true } }] },
    });
    expect((await deal.json()).result.structuredContent).toMatchObject({ payable_now: "6.00" });
    const wrong = (await (await ask("check_terms", {})).json()).result;
    expect(wrong.isError).toBe(true);
    expect(wrong.structuredContent).toBeUndefined();
  });

  it("slow a caller down, and say when an account could not be looked up", async () => {
    open();
    h.paymentLimit.mockReturnValueOnce({ reason: "rate", seconds: 9 });
    expect((await ask("check_terms", { lines })).status).toBe(429);
    const seller = { url: "https://seller.example/mcp" };
    const theirs = { adcp: { seller, media_buy_id: "one" } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.validateApiKey.mockRejectedValueOnce(new LookupUnavailable("key", undefined));
    expect((await ask("check_terms", theirs)).status).toBe(503);
    h.validateApiKey.mockRejectedValueOnce(new TypeError("ours"));
    await expect(ask("check_terms", theirs)).rejects.toThrow("ours");
  });
});

describe("MCP: tools/call validation happens before charging", () => {
  it("returns -32602 for an unknown tool", async () => {
    const body = await (
      await call({ id: 4, method: "tools/call", params: { name: "delete_everything" } })
    ).json();
    expect(body.error.code).toBe(-32602);
  });

  it("rejects a read_product call with neither url nor gtin, without auth or payment", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const res = await call({
      id: 5,
      method: "tools/call",
      params: { name: "read_product", arguments: {} },
    });
    // Not a 402: the request was malformed, so it is refused for free.
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.isError).toBe(true);
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(h.settlePayment).not.toHaveBeenCalled();
  });

  it("rejects a read_product call with BOTH url and gtin for free", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const body = await (
      await call({
        id: 5,
        method: "tools/call",
        params: { name: "read_product", arguments: { url: "https://x.com/p", gtin: "1" } },
      })
    ).json();
    expect(body.result.isError).toBe(true);
  });

  it("rejects a resolve_product call with too short a name for free", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const body = await (
      await call({
        id: 6,
        method: "tools/call",
        params: { name: "resolve_product", arguments: { name: "a" } },
      })
    ).json();
    expect(body.result.isError).toBe(true);
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(h.settlePayment).not.toHaveBeenCalled();
  });
});

describe("MCP: the x402 paywall", () => {
  const READ = {
    id: 8,
    method: "tools/call",
    params: { name: "read_product", arguments: { gtin: "8076800195057" } },
  };

  it("returns 402 with payment requirements when there is no key and no payment", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const res = await call(READ);
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.x402Version).toBe(1);
    expect(body.accepts[0].scheme).toBe("exact");
    expect(body.accepts[0].network).toBe("base-sepolia");
  });

  it("does not call the worker when payment is required but absent", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await call(READ);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 402 with the reason, and reads nothing, when the payment is not good", async () => {
    h.validateApiKey.mockResolvedValue(null);
    h.verifyPayment.mockResolvedValue({ ok: false, reason: "insufficient_balance" });
    const res = await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    expect(res.status).toBe(402);
    expect((await res.json()).settle_error).toBe("insufficient_balance");
  });

  it("reads first, then takes the payment and returns the proof", async () => {
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(ENVELOPE);
    const res = await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-payment-response")).toBe("c2V0dGxlZA==");
    expect(h.settlePayment).toHaveBeenCalledOnce();
    expect(vi.mocked(fetch).mock.invocationCallOrder[0]).toBeLessThan(
      h.settlePayment.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ["Allbirds dish soap 500 ml", "Allbirds shampoo 500 ml"],
    ["Allbirds coffee 2 x 500 g", "Allbirds coffee 2 x 750 g"],
    ["Allbirds PB-25 blender", "Allbirds AB-25 blender"],
  ])("rejects a paid search for %s before settlement", async (name, title) => {
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(JSON.stringify(sampleRead({ name }, { title, price: 48 })));
    const res = await call(
      {
        id: 9,
        method: "tools/call",
        params: { name: "resolve_product", arguments: { name } },
      },
      { "x-payment": "eyJzaWciOiIweCJ9" },
    );
    expect(res.status).toBe(200);
    const result = (await res.json()).result;
    expect(result.isError).toBe(true);
    expect(result).not.toHaveProperty("structuredContent");
    expect(result.content[0].text).not.toContain(title);
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      error: "invalid_worker_result",
      message: expect.stringMatching(/read_product.*URL or barcode/),
    });
    expect(res.headers.get("x-payment-response")).toBeNull();
    expect(h.settlePayment).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalledWith("begin_x402_settlement", expect.anything());
  });

  it("takes no payment for an empty, untrusted or failed read, or with no worker", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const paid = () => call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    for (const [body, status] of [
      [
        JSON.stringify({
          ...sampleRead(sampleCode),
          legibility_id: null,
          product: null,
          confidence: 0.2,
        }),
        200,
      ],
      [ENVELOPE, 201],
      [ENVELOPE, 503],
      [JSON.stringify({ ...sampleRead(sampleCode), calibration_version: null }), 200],
      [JSON.stringify({ product: { title: "X" }, confidence: 0.4 }), 200],
      [JSON.stringify({ error: "upstream_unavailable" }), 502],
      ["not json", 200],
    ] as const) {
      stubWorker(body, status);
      const res = await paid();
      expect(res.status).toBe(200);
      expect(res.headers.get("x-payment-response")).toBeNull();
    }
    delete process.env.LEGIBILITY_EXTRACTOR_URL;
    expect((await (await paid()).json()).result.isError).toBe(true);
    expect(h.settlePayment).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("holds the product back when the payment does not go through", async () => {
    h.validateApiKey.mockResolvedValue(null);
    h.settlePayment.mockResolvedValue({ ok: false, reason: "tx_reverted" });
    stubWorker(ENVELOPE);
    const res = await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    expect(res.status).toBe(402);
    const text = await res.text();
    expect(JSON.parse(text).settle_error).toBe("tx_reverted");
    expect(text).not.toContain('"title"');
  });

  it("bounds how often one address can present a payment", async () => {
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(JSON.stringify({ product: null, confidence: 0 }));
    const headers = { "x-payment": "eyJzaWciOiIweCJ9", "x-forwarded-for": "198.51.100.7" };
    let last = await call(READ, headers);
    for (let i = 0; i < 60; i++) last = await call(READ, headers);
    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBe("60");
  });

  it("with payments off, says how to get a key and quotes no address", async () => {
    h.validateApiKey.mockResolvedValue(null);
    for (const recipient of [undefined, `0x${"0".repeat(40)}`]) {
      if (recipient) process.env.X402_RECIPIENT = recipient;
      else delete process.env.X402_RECIPIENT;
      const res = await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Bearer");
      const text = await res.text();
      expect(JSON.parse(text).error.message).toContain("https://legibility.io/dashboard/keys");
      expect(text).not.toContain("0x0000");
    }
    const bad = await (await call(READ, AUTH)).json();
    expect(bad.error.message).toContain("unknown or revoked");
    expect(h.verifyPayment).not.toHaveBeenCalled();
  });

  it("does not meter an x402 call against any account", async () => {
    // The payment is settled on-chain by the facilitator. Metering it against an account
    // would double-charge, and there is no account to charge in the first place.
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(ENVELOPE);
    await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    expect(h.inserts).toHaveLength(0);
  });

  it("does not rate-limit or quota-check an x402 call", async () => {
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(ENVELOPE);
    await call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    expect(h.rateCheck).not.toHaveBeenCalled();
    expect(h.entitlementCheck).not.toHaveBeenCalled();
  });

  it("never asks for payment when a valid key is presented", async () => {
    stubWorker(ENVELOPE);
    const res = await call(READ, AUTH);
    expect(res.status).toBe(200);
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(h.settlePayment).not.toHaveBeenCalled();
  });
});

describe("MCP: a failed lookup is a temporary fault", () => {
  it("answers 503 for the key and for the plan, and reads nothing", async () => {
    const READ = {
      id: 12,
      method: "tools/call",
      params: { name: "read_product", arguments: sampleCode },
    };
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    h.validateApiKey.mockRejectedValueOnce(new LookupUnavailable("key", "57P01"));
    const key = await call(READ, AUTH);
    h.entitlementCheck.mockRejectedValueOnce(new LookupUnavailable("entitlement", undefined));
    const plan = await call(READ, AUTH);
    for (const res of [key, plan]) {
      expect(res.status).toBe(503);
      expect(res.headers.get("retry-after")).toBe("5");
      const body = await res.json();
      expect(body).toMatchObject({ jsonrpc: "2.0", id: 12, error: { code: -32097 } });
      expect(body.error.message).toMatch(/earlier.*may have counted/i);
      expect(body.error.message).toContain("Idempotency-Key");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    h.validateApiKey.mockRejectedValueOnce(new Error("bug"));
    await expect(call(READ, AUTH)).rejects.toThrow("bug");
    h.entitlementCheck.mockRejectedValueOnce(new Error("bug"));
    await expect(call(READ, AUTH)).rejects.toThrow("bug");
    h.rateCheck.mockRejectedValueOnce(new Error("bug"));
    await expect(call(READ, AUTH)).rejects.toThrow("bug");
    const receipts = await import("@/lib/api/read-receipt");
    const reserve = vi.spyOn(receipts, "reserveRead").mockRejectedValueOnce(new Error("bug"));
    try {
      await expect(call(READ, AUTH)).rejects.toThrow("bug");
    } finally {
      reserve.mockRestore();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("MCP: keyed calls are metered", () => {
  const READ = {
    id: 9,
    method: "tools/call",
    params: { name: "read_product", arguments: { gtin: "8076800195057" } },
  };

  it("writes a usage row for a keyed call", async () => {
    stubWorker(ENVELOPE);
    await call(READ, AUTH);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ user_id: "user-1", endpoint: "/api/mcp" });
  });

  it("gives the sealed receipt with the read when there is one", async () => {
    const receipt = {
      id: "r",
      url: "https://legibility.io/receipt/r",
      sha256: "s",
      statement: "{}",
    };
    h.sealRead.mockResolvedValueOnce(receipt);
    stubWorker(ENVELOPE);
    const { result } = await (await call(READ, AUTH)).json();
    expect(JSON.parse(result.content[0].text)).toMatchObject({ receipt });
    expect(result.structuredContent).toMatchObject({ receipt });
    expect(h.sealRead).toHaveBeenCalledWith(expect.anything(), "user-1");
  });

  it("applies the quota gate to keyed calls", async () => {
    h.entitlementCheck.mockResolvedValue({ allowed: false, reason: "quota_exceeded" });
    const res = await call(READ, AUTH);
    expect(res.status).toBe(402);
  });
});

describe("initialize: the first client that uses a key (A2)", () => {
  const init = (clientInfo: unknown) => ({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", clientInfo },
  });

  it("6. records clientInfo.name against the key that sent it", async () => {
    h.validateApiKey.mockResolvedValue(PRINCIPAL);
    const res = await call(init({ name: "Example Client", version: "1.0" }), AUTH);
    expect(res.status).toBe(200);
    expect(h.recordKeyClient).toHaveBeenCalledWith("key-1", "Example Client");
  });

  it("records nothing without a key, with a rejected key or with a malformed name", async () => {
    await call(init({ name: "Example Client" }));
    h.validateApiKey.mockResolvedValue(null);
    await call(init({ name: "Example Client" }), AUTH);
    h.validateApiKey.mockResolvedValue(PRINCIPAL);
    await call(init({ name: "<script>" }), AUTH);
    await call(init(undefined), AUTH);
    expect(h.recordKeyClient).not.toHaveBeenCalled();
  });

  it("discovery never fails on it", async () => {
    h.validateApiKey.mockRejectedValue(new Error("database down"));
    const res = await call(init({ name: "Example Client" }), AUTH);
    expect(res.status).toBe(200);
    expect((await res.json()).result.serverInfo.name).toBe("legibility-mcp");
  });
});

describe("A7: titles, output schemas, annotations and structured results", () => {
  it("tools/list shows every title, annotation and output schema", async () => {
    const body = await (await call({ id: 2, method: "tools/list" })).json();
    const products = body.result.tools.filter((t: { name: string }) =>
      ["read_product", "resolve_product"].includes(t.name),
    );
    expect(products).toHaveLength(2);
    for (const t of body.result.tools) {
      expect(typeof t.title).toBe("string");
      expect(t.annotations).toBeTruthy();
    }
    for (const t of products) {
      expect(typeof t.title).toBe("string");
      expect(t.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      });
      expect(t.outputSchema.required).toEqual(["product", "confidence"]);
    }
  });

  it("initialize reports the server's title and registry version", async () => {
    const body = await (await call({ id: 1, method: "initialize", params: {} })).json();
    expect(body.result.serverInfo).toEqual({
      name: "legibility-mcp",
      title: "Legibility",
      version: "0.4.0",
    });
  });

  it("a keyed call returns structuredContent beside the text", async () => {
    h.validateApiKey.mockResolvedValue(PRINCIPAL);
    h.rateCheck.mockResolvedValue({ allowed: true, limit: 60, used: 1, reset: 60 });
    h.entitlementCheck.mockResolvedValue({ allowed: true });
    process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
    process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token-for-tests";
    stubWorker(ENVELOPE);
    const body = await (
      await call(
        { id: 3, method: "tools/call", params: { name: "read_product", arguments: sampleCode } },
        AUTH,
      )
    ).json();
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toEqual(JSON.parse(ENVELOPE));
    expect(JSON.parse(body.result.content[0].text)).toEqual(body.result.structuredContent);
  });

  it("an upstream failure is an error result with no structuredContent", async () => {
    h.validateApiKey.mockResolvedValue(PRINCIPAL);
    h.rateCheck.mockResolvedValue({ allowed: true, limit: 60, used: 1, reset: 60 });
    h.entitlementCheck.mockResolvedValue({ allowed: true });
    process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
    process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token-for-tests";
    stubWorker(JSON.stringify({ error: "upstream_unavailable" }), 502);
    const body = await (
      await call(
        { id: 4, method: "tools/call", params: { name: "read_product", arguments: sampleCode } },
        AUTH,
      )
    ).json();
    expect(body.result.isError).toBe(true);
    expect(body.result.structuredContent).toBeUndefined();
  });
});

describe("A5: every x402 attempt is one ledger row", () => {
  const PAYMENT = Buffer.from(
    JSON.stringify({
      payload: { authorization: { nonce: `0x${"cd".repeat(32)}`, value: "10000" } },
    }),
  ).toString("base64");
  const CALL = {
    id: 9,
    method: "tools/call",
    params: { name: "read_product", arguments: sampleCode },
  };

  const pay = () => call(CALL, { "x-payment": PAYMENT, "x-real-ip": "192.0.2.60" });

  function paymentAttempt() {
    h.validateApiKey.mockResolvedValue(null);
    stubWorker(ENVELOPE);
  }

  async function refused(res: Response, status: number, code: number, reason: RegExp) {
    expect(res.status).toBe(status);
    expect(res.headers.get("x-payment-response")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      jsonrpc: "2.0",
      id: 9,
      error: { code, message: expect.stringMatching(reason) },
    });
  }

  it.each([
    [null, 503, -32092, /could not verify/i],
    ["settled", 409, -32090, /already settled/i],
    ["pending", 409, -32090, /pending confirmation/i],
  ] as const)(
    "does not quote again after declined verification with ledger response %s",
    async (state, status, code, message) => {
      paymentAttempt();
      h.verifyPayment.mockResolvedValue({ ok: false, reason: "insufficient_balance" });
      h.rpc.mockResolvedValueOnce({ data: state, error: null });
      await refused(await pay(), status, code, message);
      expect(h.rpc).toHaveBeenCalledWith(
        "record_x402_settlement",
        expect.objectContaining({ _status: "failed" }),
      );
      expect(fetch).not.toHaveBeenCalled();
      expect(h.settlePayment).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ ok: false, malformed: true, reason: "bad_payment" }, 402],
    [{ ok: false, unavailable: true }, 503],
  ] as const)(
    "keeps malformed payments and provider downtime out of the ledger (%#)",
    async (result, status) => {
      paymentAttempt();
      h.verifyPayment.mockResolvedValue(result);
      const response = await pay();
      if (status === 503) await refused(response, status, -32092, /verification is unavailable/i);
      else expect(response.status).toBe(402);
      expect(fetch).not.toHaveBeenCalled();
      expect(h.rpc).not.toHaveBeenCalled();
      expect(h.settlePayment).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      { state: "reserved", id: "00000000-0000-4000-8000-000000000001" },
      503,
      -32092,
      /could not verify/i,
    ],
    [{ state: "settled" }, 409, -32090, /already settled/i],
    [{ state: "pending" }, 409, -32090, /pending confirmation/i],
    [null, 503, -32092, /could not verify/i],
  ] as const)(
    "requires a reservation for this attempt before settlement (%#)",
    async (data, status, code, message) => {
      paymentAttempt();
      h.rpc.mockResolvedValueOnce({ data, error: null });
      await refused(await pay(), status, code, message);
      expect(fetch).toHaveBeenCalledOnce();
      expect(h.rpc).toHaveBeenCalledOnce();
      expect(h.settlePayment).not.toHaveBeenCalled();
    },
  );

  it("reports a full verification queue without starting another payment", async () => {
    paymentAttempt();
    h.paymentLimit.mockReturnValueOnce({ reason: "busy", seconds: 12 });
    const res = await pay();
    expect(res.headers.get("retry-after")).toBe("12");
    await refused(res, 503, -32092, /verification is unavailable/i);
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.settlePayment).not.toHaveBeenCalled();
  });

  it("leaves a lost settlement pending and withholds the product", async () => {
    paymentAttempt();
    h.settlePayment.mockResolvedValue({ ok: false, uncertain: true });
    await refused(await pay(), 503, -32091, /do not pay again/i);
    expect(h.settlePayment).toHaveBeenCalledOnce();
    expect(h.rpc).toHaveBeenCalledOnce();
    expect(h.rpc).toHaveBeenCalledWith("begin_x402_settlement", expect.anything());
  });

  it.each(["settled", "pending", null])(
    "does not invite a second payment after a failed settlement with ledger reply %s",
    async (state) => {
      paymentAttempt();
      h.settlePayment.mockResolvedValue({ ok: false, reason: "insufficient_balance" });
      h.rpc
        .mockImplementationOnce(async (_, args) => ({
          data: { state: "reserved", id: args._attempt_id },
          error: null,
        }))
        .mockResolvedValueOnce({ data: state, error: null });
      await refused(await pay(), 409, -32090, /do not pay again/i);
      expect(h.settlePayment).toHaveBeenCalledOnce();
      expect(h.rpc).toHaveBeenCalledTimes(2);
    },
  );

  it("still delivers a provider proof when the local confirmation is lost", async () => {
    paymentAttempt();
    h.rpc
      .mockImplementationOnce(async (_, args) => ({
        data: { state: "reserved", id: args._attempt_id },
        error: null,
      }))
      .mockRejectedValueOnce(new Error("private transport failure"));
    const response = await pay();
    expect(response.status).toBe(200);
    expect(response.headers.get("x-payment-response")).toBe("c2V0dGxlZA==");
    expect((await response.json()).result.structuredContent).toBeDefined();
    expect(h.settlePayment).toHaveBeenCalledOnce();
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it("records a settled payment, then serves the call", async () => {
    h.validateApiKey.mockResolvedValue(null);
    process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
    process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token-for-tests";
    stubWorker(ENVELOPE);
    await call(CALL, { "x-payment": PAYMENT });
    expect(h.rpc).toHaveBeenCalledWith(
      "record_x402_settlement",
      expect.objectContaining({
        _status: "settled",
        _network: "base-sepolia",
        _tool: "read_product",
      }),
    );
  });

  it("records a failed payment as failed", async () => {
    h.validateApiKey.mockResolvedValue(null);
    h.verifyPayment.mockResolvedValue({ ok: false, reason: "insufficient_balance" });
    const res = await call(CALL, { "x-payment": PAYMENT });
    expect(res.status).toBe(402);
    expect(h.rpc).toHaveBeenCalledWith(
      "record_x402_settlement",
      expect.objectContaining({ _status: "failed", _failure_reason: "insufficient_balance" }),
    );
  });
});

describe("A8: x402 stays outside the trial", () => {
  it("8. an x402 call never gets the trial's 'nothing charged' message", async () => {
    const CALL = {
      id: 10,
      method: "tools/call",
      params: { name: "read_product", arguments: sampleCode },
    };
    h.validateApiKey.mockResolvedValue(null);
    const quote = await (await call(CALL)).text();
    h.verifyPayment.mockResolvedValue({ ok: false, reason: "insufficient_balance" });
    const failed = await (await call(CALL, { "x-payment": "e30=" })).text();
    for (const body of [quote, failed]) {
      expect(body).not.toMatch(/nothing (was )?charged/i);
      expect(body).not.toContain("trial");
    }
    expect(h.entitlementCheck).not.toHaveBeenCalled();
  });

  it("a keyed call whose trial is used up gets the trial words over MCP", async () => {
    h.validateApiKey.mockResolvedValue(PRINCIPAL);
    h.rateCheck.mockResolvedValue({ allowed: true, limit: 60, used: 1, reset: 60 });
    h.entitlementCheck.mockResolvedValue({
      allowed: false,
      reason: "trial_used_up",
      included_calls: 5000,
    });
    const body = await (
      await call(
        {
          id: 11,
          method: "tools/call",
          params: { name: "read_product", arguments: sampleCode },
        },
        AUTH,
      )
    ).json();
    expect(body.error.message).toContain("trial is used up");
    expect(body.error.message).toContain("Nothing was charged");
  });
});

it.each(["rate", "allowance"])(
  "MCP can confirm an earlier receipt with exhausted %s",
  async (gate) => {
    if (gate === "rate")
      h.rateCheck.mockResolvedValue({ allowed: false, limit: 60, used: 60, reset: 25 });
    else h.entitlementCheck.mockResolvedValue({ allowed: false, reason: "quota_exceeded" });
    stubWorker(ENVELOPE);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reply = (data: unknown) =>
      ({ error: null, data, status: 200, statusText: "OK", count: null }) as never;
    const mock = vi
      .spyOn(supabaseAdmin, "rpc")
      .mockResolvedValueOnce(
        reply({ state: "recorded", request_id: "req_earlier", status: 200, billable: true }),
      )
      .mockResolvedValueOnce(reply({ state: "busy" }));
    const message = {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "read_product", arguments: sampleCode },
    };
    try {
      const res = await call(message, { ...AUTH, "Idempotency-Key": "old" });
      expect(res.status).toBe(409);
      expect((await res.json()).error.data.receipt.request_id).toBe("req_earlier");
      expect(mock).toHaveBeenCalledWith(
        "reserve_product_read",
        expect.objectContaining({ _delivery_id: null }),
      );
      const denied = await call({ ...message, id: 0 }, { ...AUTH, "Idempotency-Key": "new" });
      expect(denied.status).toBe(gate === "rate" ? 429 : 402);
      expect(denied.headers.get("cache-control")).toBe("no-store");
      expect(await denied.json()).toMatchObject({
        id: 0,
        error: { code: gate === "rate" ? -32099 : -32098 },
      });
      if (gate === "rate") {
        expect(denied.headers.get("retry-after")).toBe("25");
        expect(denied.headers.get("x-ratelimit-limit")).toBe("60");
        expect(denied.headers.get("x-ratelimit-remaining")).toBe("0");
        expect(denied.headers.get("x-ratelimit-reset")).toBe("25");
      }
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      mock.mockRestore();
    }
  },
);

describe("MCP: correlate a request before any charge", () => {
  const read = {
    jsonrpc: "2.0",
    method: "tools/call",
    params: { name: "read_product", arguments: sampleCode },
  };

  it("proposes the server version for an unknown client version", async () => {
    const res = await call({
      jsonrpc: "2.0",
      id: 0,
      method: "initialize",
      params: { protocolVersion: "2099-01-01" },
    });
    expect(await res.json()).toMatchObject({ id: 0, result: { protocolVersion: "2025-11-25" } });
  });

  it("rejects malformed negotiation before recording the client", async () => {
    const res = await call(
      {
        jsonrpc: "2.0",
        id: "hello",
        method: "initialize",
        params: { protocolVersion: [], clientInfo: { name: "Sample" } },
      },
      AUTH,
    );
    expect(await res.json()).toMatchObject({ id: "hello", error: { code: -32602 } });
    expect(h.validateApiKey).not.toHaveBeenCalled();
  });

  it("accepts a notification without a response body or user lookup", async () => {
    const res = await call(
      { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } },
      AUTH,
    );
    expect(res.status).toBe(202);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(h.validateApiKey).not.toHaveBeenCalled();
  });

  it.each(
    [
      read,
      ...[null, [], { private: "personal-input" }, true, Number.MAX_SAFE_INTEGER + 1, 0.5].map(
        (id) => ({ ...read, id }),
      ),
      { ...read, jsonrpc: "1.0", id: 1 },
      { ...read, id: 1, result: {} },
      { ...read, id: 1, error: null },
      { ...read, id: 2, params: [] },
      { ...read, id: 3, params: null },
      { ...read, id: 4, method: null },
      { ...read, id: 5, method: "notifications/initialized" },
      { ...read, id: 6, method: "" },
      null,
      [],
      false,
    ].map((message) => ({ message })),
  )("rejects malformed message %# before any key or payment lookup", async ({ message }) => {
    for (const headers of [AUTH, { "x-payment": "e30=" }]) {
      const res = await call(message, headers);
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const data = await res.json();
      expect(data.error.code).toBe(-32600);
      expect(JSON.stringify(data)).not.toContain("personal-input");
    }
    expect(h.validateApiKey).not.toHaveBeenCalled();
    expect(h.verifyPayment).not.toHaveBeenCalled();
    expect(h.settlePayment).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(0);
  });

  it("refuses an unsupported transport version before reserving usage", async () => {
    const res = await call(
      { ...read, id: "client-1" },
      { ...AUTH, "MCP-Protocol-Version": "2099-01-01" },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      id: "client-1",
      error: { code: -32022, data: { requested: "2099-01-01" } },
    });
    expect(h.validateApiKey).not.toHaveBeenCalled();
  });

  it.each([
    ["2025-03-26", 0],
    ["2025-06-18", "request-1"],
    ["2025-06-18", -7],
  ])("retains a valid ID with %s", async (version, id) => {
    stubWorker(ENVELOPE);
    const res = await call({ ...read, id }, { ...AUTH, "MCP-Protocol-Version": version });
    expect(await res.json()).toMatchObject({ id, result: { isError: false } });
    expect(h.inserts).toHaveLength(1);
  });

  it("declines a non-string tool name without repeating the value", async () => {
    const res = await call({ ...read, id: 44, params: { name: ["personal-input"] } }, AUTH);
    const data = await res.json();
    expect(data.error.code).toBe(-32602);
    expect(JSON.stringify(data)).not.toContain("personal-input");
    expect(h.validateApiKey).not.toHaveBeenCalled();
  });
});

describe("MCP: a rejected output cannot count as delivery", () => {
  it.each(["api-key", "test-payment"])(
    "withholds both representations on a schema mismatch via %s",
    async (kind) => {
      // Inject drift *after* the worker guard issued a billable stamp. The MCP
      // serializer applies its own schema before delivering the result.
      const reads = await import("@/lib/api/product-read.server");
      const real = reads.readProduct;
      stubWorker(ENVELOPE);
      const changed = vi
        .spyOn(reads, "readProduct")
        .mockImplementationOnce(async (config, input) => {
          const original = await real(config, input);
          if (!original.envelope || !original.stamp.billable)
            throw new Error("Missing control product");
          return { ...original, envelope: { ...original.envelope, confidence: 2 } };
        });
      const paid = kind === "test-payment";
      if (paid) h.validateApiKey.mockResolvedValue(null);
      try {
        const res = await call(
          {
            jsonrpc: "2.0",
            id: "test",
            method: "tools/call",
            params: { name: "read_product", arguments: sampleCode },
          },
          paid ? { "x-payment": "eyJzaWciOiIweCJ9" } : AUTH,
        );
        const body = await res.json();
        expect(changed).toHaveBeenCalledOnce();
        expect(body.result.isError).toBe(true);
        expect(body.result.structuredContent).toBeUndefined();
        expect(h.settlePayment).not.toHaveBeenCalled();
        if (paid) expect(h.inserts).toHaveLength(0);
        else
          expect(h.inserts).toMatchObject([
            {
              status: 502,
              billable: false,
              request_id: null,
              product_returned: null,
              confidence: null,
              cost_usd: JSON.parse(ENVELOPE).cost_usd,
            },
          ]);
        const text = JSON.parse(body.result.content[0].text);
        expect(text).toMatchObject({ error: "invalid_worker_result" });
        expect(text.product).toBeUndefined();
      } finally {
        changed.mockRestore();
      }
    },
  );
});

describe("MCP: keyed requests when state changes mid-call", () => {
  const read = {
    id: 12,
    method: "tools/call",
    params: { name: "read_product", arguments: sampleCode },
  };
  const retry = { ...AUTH, "idempotency-key": "same-read" };
  beforeEach(() => stubWorker(ENVELOPE));
  it.each([
    ["rate", 503, -32097, "5"],
    ["reservation", 503, -32097, "5"],
    ["pending", 409, -32095, "5"],
    ["revoked", 401, -32095, null],
    ["busy", 429, -32095, "5"],
    ["fuse", 402, -32098, null],
  ] as const)("keeps a %s refusal separate from delivery", async (step, status, code, wait) => {
    if (step === "rate") h.rateCheck.mockRejectedValueOnce(new LookupUnavailable("rate", "DOWN"));
    else if (step === "fuse")
      h.entitlementCheck.mockResolvedValueOnce({ allowed: false, reason: "cost_fuse" });
    else h.reserve.mockResolvedValueOnce({ data: { state: step }, error: null });
    const res = await call(read, step === "fuse" ? AUTH : retry);
    expect(res.status).toBe(status);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe(wait);
    const body = await res.json();
    expect(body).toMatchObject({ id: 12, error: { code } });
    if (step === "fuse") expect(body.error.message).toMatch(/safety limit/i);
    expect(fetch).not.toHaveBeenCalled();
    expect(h.inserts).toEqual([]);
    expect(h.settlePayment).not.toHaveBeenCalled();
  });

  it("resolves a lost usage reply by receipt even after the last included read", async () => {
    h.lostUsage = true;
    h.usageReadback.mockRejectedValue(new Error("private readback failure"));
    const first = await call(read, retry);
    expect(first.status).toBe(503);
    expect(await first.json()).toEqual({
      jsonrpc: "2.0",
      id: 12,
      error: { code: -32094, message: expect.stringMatching(/idempotency-key/i) },
    });
    expect(h.inserts).toHaveLength(2);
    expect(h.inserts[0].delivery_id).toBeTruthy();
    expect(h.inserts[1].delivery_id).toEqual(h.inserts[0].delivery_id);
    expect(h.usageReadback).toHaveBeenCalledTimes(2);
    h.entitlementCheck.mockResolvedValueOnce({
      allowed: false,
      reason: "quota_exceeded",
      included_calls: 1,
    });
    const receipt = { status: 200, billable: true, request_id: "req_first" };
    h.reserve.mockResolvedValueOnce({ data: { state: "recorded", ...receipt }, error: null });
    const second = await call(read, retry);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({
      id: 12,
      error: { data: { error: "read_recorded", receipt } },
    });
    expect(h.reserve).toHaveBeenLastCalledWith(expect.objectContaining({ _delivery_id: null }));
    expect(fetch).toHaveBeenCalledOnce();
    expect(h.inserts).toHaveLength(2);
  });
});

describe("MCP: the revision of 28 July 2026, which has no handshake", () => {
  const V = "2026-07-28";
  const META = {
    "io.modelcontextprotocol/protocolVersion": V,
    "io.modelcontextprotocol/clientInfo": { name: "Buying Agent", version: "2.1" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const modern = (
    method: string,
    params: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) =>
    call(
      { jsonrpc: "2.0", id: "m-1", method, params: { _meta: META, ...params } },
      { "MCP-Protocol-Version": V, "Mcp-Method": method, ...headers },
    );
  const READ = { name: "read_product", arguments: sampleCode };

  it("says what it supports before anything else is asked", async () => {
    const res = await modern("server/discover");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: "m-1",
      result: {
        resultType: "complete",
        supportedVersions: ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"],
        capabilities: { tools: {} },
        cacheScope: "public",
        ttlMs: 3_600_000,
        _meta: { "io.modelcontextprotocol/serverInfo": { name: "legibility-mcp" } },
      },
    });
  });

  it("lists the tools with how long the list may be kept", async () => {
    const { result } = await (await modern("tools/list")).json();
    expect(result.tools.map((t: { name: string }) => t.name)).toEqual([
      "dispute_check",
      "get_evidence",
      "read_product",
      "resolve_product",
      "can_buy",
    ]);
    expect(result).toMatchObject({ resultType: "complete", cacheScope: "public" });
  });

  it("reads a product, charges it once and notes which client asked", async () => {
    stubWorker(ENVELOPE);
    const res = await modern("tools/call", READ, { ...AUTH, "Mcp-Name": "read_product" });
    const { result } = await res.json();
    expect(result).toMatchObject({ resultType: "complete", isError: false });
    expect(result.structuredContent.product).toBeTruthy();
    expect(h.inserts).toHaveLength(1);
    expect(h.validateApiKey).toHaveBeenCalledWith("lgk_valid", { client: "Buying Agent" });
  });

  it("lists the tools for a client that keeps its name to itself", async () => {
    const { "io.modelcontextprotocol/clientInfo": _, ...unnamed } = META;
    expect((await modern("tools/list", { _meta: unnamed })).status).toBe(200);
  });

  it("accepts a tool name sent in the encoded form", async () => {
    stubWorker(ENVELOPE);
    const name = `=?base64?${Buffer.from("read_product").toString("base64")}?=`;
    const res = await modern("tools/call", READ, { ...AUTH, "Mcp-Name": name });
    expect((await res.json()).result.isError).toBe(false);
  });

  it.each([
    ["no version in the body", "tools/list", { _meta: {} }, {}, -32602],
    ["no information at all", "tools/list", { _meta: undefined }, {}, -32602],
    [
      "a version that is not text",
      "tools/list",
      { _meta: { ...META, "io.modelcontextprotocol/protocolVersion": 7 } },
      {},
      -32602,
    ],
    [
      "no capabilities",
      "tools/list",
      { _meta: { "io.modelcontextprotocol/protocolVersion": V } },
      {},
      -32602,
    ],
    [
      "a version we do not serve",
      "tools/list",
      { _meta: { ...META, "io.modelcontextprotocol/protocolVersion": "1900-01-01" } },
      { "MCP-Protocol-Version": "1900-01-01" },
      -32022,
    ],
    [
      "a different header version",
      "tools/list",
      {},
      { "MCP-Protocol-Version": "2025-11-25" },
      -32020,
    ],
    ["a different method header", "tools/list", {}, { "Mcp-Method": "tools/call" }, -32020],
    ["a different tool header", "tools/call", READ, { "Mcp-Name": "resolve_product" }, -32020],
    ["no tool header", "tools/call", READ, {}, -32020],
  ])("refuses %s before any lookup or charge", async (_, method, params, headers, code) => {
    const res = await modern(method, params, { ...AUTH, ...headers } as Record<string, string>);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(code);
    expect(h.validateApiKey).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(0);
  });

  it("answers an unknown or removed method with 404 and an unknown tool with 400", async () => {
    for (const name of ["resources/list", "initialize", "ping"]) {
      const method = await modern(name);
      expect([method.status, (await method.json()).error.code]).toEqual([404, -32601]);
    }
    const tool = await modern("tools/call", { name: "nothing" }, { "Mcp-Name": "nothing" });
    expect([tool.status, (await tool.json()).error.code]).toEqual([400, -32602]);
  });

  it("moves our own error codes out of the range the revision keeps for itself", async () => {
    delete process.env.X402_RECIPIENT;
    h.validateApiKey.mockResolvedValue(null);
    const res = await modern("tools/call", READ, { "Mcp-Name": "read_product" });
    expect([res.status, (await res.json()).error.code]).toEqual([401, -32016]);
    expect(res.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("passes a payment quote through untouched", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const res = await modern("tools/call", READ, { "Mcp-Name": "read_product" });
    expect(res.status).toBe(402);
    const quote = await res.json();
    expect(quote.accepts).toHaveLength(1);
    expect(quote).not.toHaveProperty("_meta");
  });

  it("serves an older version named in the body by the older rules", async () => {
    const old = { ...META, "io.modelcontextprotocol/protocolVersion": "2025-11-25" };
    const res = await modern("ping", { _meta: old }, { "MCP-Protocol-Version": "2025-11-25" });
    expect((await res.json()).result).toEqual({});
  });

  it("still opens a handshake and accepts a notification under the new header alone", async () => {
    const hello = await modern("initialize", { _meta: undefined, protocolVersion: V });
    expect((await hello.json()).result.protocolVersion).toBe("2025-11-25");
    const note = await call(
      { jsonrpc: "2.0", method: "notifications/cancelled" },
      { "MCP-Protocol-Version": V },
    );
    expect(note.status).toBe(202);
  });
});
