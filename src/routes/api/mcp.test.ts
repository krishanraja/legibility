import { beforeEach, describe, expect, it, vi } from "vitest";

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
  validateApiKey: vi.fn(),
  recordKeyClient: vi.fn(),
  rateCheck: vi.fn(),
  entitlementCheck: vi.fn(),
  verifyPayment: vi.fn(),
  settlePayment: vi.fn(),
  rpc: vi.fn(async () => ({ data: null, error: null })),
  inserts: [] as Record<string, unknown>[],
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
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        if (table === "usage_events") h.inserts.push(row);
        return Promise.resolve({ error: null });
      },
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
    }),
    rpc: h.rpc,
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
    vi.fn(async () => ({ status, text: async () => bodyText }) as Response),
  );
}

const ENVELOPE = JSON.stringify({ product: { title: "X" }, confidence: 0.9, cost_usd: 0.004 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  h.inserts.length = 0;
  process.env.LEGIBILITY_EXTRACTOR_URL = "https://legibility-worker.vercel.app/extract";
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

  it("echoes the client's requested protocolVersion", async () => {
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
    expect(names).toEqual(["read_product", "resolve_product"]);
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

  it("takes no payment for an empty, untrusted or failed read, or with no worker", async () => {
    h.validateApiKey.mockResolvedValue(null);
    const paid = () => call(READ, { "x-payment": "eyJzaWciOiIweCJ9" });
    for (const [body, status] of [
      [JSON.stringify({ product: null, confidence: 0.2 }), 200],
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
      params: { name: "read_product", arguments: { gtin: "1" } },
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
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    h.validateApiKey.mockRejectedValueOnce(new Error("bug"));
    await expect(call(READ, AUTH)).rejects.toThrow("bug");
    h.entitlementCheck.mockRejectedValueOnce(new Error("bug"));
    await expect(call(READ, AUTH)).rejects.toThrow("bug");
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
    for (const t of body.result.tools) {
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
        { id: 3, method: "tools/call", params: { name: "read_product", arguments: { gtin: "1" } } },
        AUTH,
      )
    ).json();
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toEqual(JSON.parse(ENVELOPE));
    expect(body.result.content[0].text).toBe(ENVELOPE);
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
        { id: 4, method: "tools/call", params: { name: "read_product", arguments: { gtin: "1" } } },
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
    params: { name: "read_product", arguments: { gtin: "1" } },
  };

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
      params: { name: "read_product", arguments: { gtin: "1" } },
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
          params: { name: "read_product", arguments: { gtin: "1" } },
        },
        AUTH,
      )
    ).json();
    expect(body.error.message).toContain("trial is used up");
    expect(body.error.message).toContain("Nothing was charged");
  });
});
