import { afterEach, describe, it, expect, vi } from "vitest";
import { cacheReply, sampleCode, sampleRead } from "@/test/worker-response";
import {
  readError,
  readProduct,
  reviewSavedRead,
  selector,
  selectorError,
  workerConfig,
} from "./product-read.server";
import { boundedText, requestJson } from "./bounded-json";

const h = vi.hoisted(() => ({ rpc: vi.fn(), permit: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
vi.mock("./permitted-page", () => ({
  assertPermitted: h.permit,
  RobotsDisallowedError: class extends Error {},
}));
import { RobotsDisallowedError } from "./permitted-page";
const clear = { status: 200, error: null, data: { state: "clear", legibility_id: null } };
const refused = { status: 200, error: null, data: { state: "takedown", legibility_id: null } };
const canonical = "lg_" + "c".repeat(27);
const ready = { status: 200, error: null, data: { state: "ready", legibility_id: canonical } };
const shop = { url: "https://shop.example/p" };
import { beforeEach } from "vitest";
beforeEach(() => {
  vi.resetAllMocks();
  h.rpc.mockImplementation(async (_method, args) => cacheReply(args));
});
afterEach(() => vi.unstubAllGlobals());
const config = { url: "https://worker.example/", token: "test" };
function worker(res: Response) {
  const stub = vi.fn(async () => res);
  vi.stubGlobal("fetch", stub);
  return stub;
}
describe("reader contract", () => {
  it("explains a storefront restriction without echoing a link or recommending a different SKU", () => {
    const url = "https://shop.example/products/jug?variant=2";
    const other = "https://shop.example/kettle";
    for (const tool of ["brief_product", "read_product"] as const) {
      expect(selector(tool, { url })).toBeNull();
    }
    for (const input of [{ url }, { urls: [other, url] }]) {
      const message = selectorError(input, "default");
      expect(message).toMatch(/variant.*barcode/i);
      expect(message).not.toContain(url);
    }
    for (const input of [
      null,
      0,
      {},
      { url: "private" },
      { url: [] },
      { urls: 2 },
      { urls: [other, other] },
      { urls: Array(6).fill(url) },
    ]) {
      expect(selectorError(input, "default")).toBe("default");
    }
  });

  it("normalises names and rejects the wrong selector, private URLs, extra inputs and non-GS1 digits", () => {
    expect(selector("resolve_product", { name: "  a b  " })).toEqual({ name: "a b" });
    expect(selector("read_product", { name: "a b" })).toBeNull();
    expect(selector("resolve_product", sampleCode)).toBeNull();
    for (const input of [
      null,
      { url: "http://localhost" },
      { url: "https://127.0.0.1/p" },
      { url: "https://internal.lan" },
      { ...sampleCode, name: "a b" },
      { ...sampleCode, extra: true },
      { gtin: "8076800195058" },
    ]) {
      expect(selector("brief_product", input)).toBeNull();
    }
  });
  it("withholds wrong content types, redirections, blank and oversized responses", async () => {
    for (const res of [
      new Response(JSON.stringify(sampleRead(sampleCode))),
      new Response(null, { status: 204 }),
      new Response(null, { headers: { "content-type": "application/json" } }),
      new Response("x".repeat(512 * 1024 + 1), { headers: { "content-type": "application/json" } }),
    ]) {
      const stub = worker(res);
      const answer = await readProduct(config, sampleCode);
      expect(answer).toMatchObject({
        status: 502,
        envelope: null,
        stamp: { billable: false, worker_cost_complete: false },
      });
      expect(stub).toHaveBeenCalledWith(config.url, expect.objectContaining({ redirect: "error" }));
    }
  });
  it("preserves the confirmed variant but removes a previous caller’s tracker and fragment", async () => {
    const input = { url: "https://shop.example/p?variant=3" };
    const raw = sampleRead(input, { cached: true });
    raw.product!.url += "&utm_source=prior#private";
    worker(Response.json(raw));
    const result = await readProduct(config, input);
    expect(result.status).toBe(200);
    expect(result.envelope!.product!.url).toBe(input.url);
    expect(JSON.stringify(result)).not.toContain("prior");
  });
  it("reconciles the same cache timestamp returned by PostgREST with an explicit UTC offset", async () => {
    const at = new Date().toISOString();
    const raw = sampleRead(sampleCode, { at: at.replace("Z", "+00:00"), cached: true });
    worker(Response.json(raw));
    const { envelope } = await readProduct(config, sampleCode);
    expect(envelope?.as_of).toBe(at);
    expect(envelope?.sources[0].fetched_at).toBe(at);
  });
  it("rejects a mismatched identity, including for a metered read", async () => {
    worker(Response.json(sampleRead({ url: "https://something.example/" })));
    expect(await readProduct(config, sampleCode)).toMatchObject({
      status: 502,
      stamp: { billable: false },
      error: "invalid_worker_result",
    });
  });
});
describe("bounded JSON", () => {
  it("rejects a missing body and counts bytes across chunk boundaries", async () => {
    await expect(boundedText(new Response(null), 4)).rejects.toThrow("Missing body");
    const sample = new TextEncoder().encode("£1");
    const stream = () =>
      new ReadableStream({
        start(c) {
          c.enqueue(sample.slice(0, 1));
          c.enqueue(sample.slice(1));
          c.close();
        },
      });
    expect(await boundedText(new Response(stream()), 3)).toBe("£1");
    await expect(boundedText(new Response(stream()), 2)).rejects.toThrow(RangeError);
    await expect(
      requestJson(
        new Request(config.url, { method: "POST", body: JSON.stringify("a".repeat(33000)) }),
      ),
    ).rejects.toThrow(RangeError);
  });
  it("does not let an upstream cancellation error replace the size failure", async () => {
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(3));
      },
      cancel() {
        throw Error("reader stopped");
      },
    });
    await expect(boundedText(new Response(stream), 1)).rejects.toThrow(RangeError);
  });
  it("stops on invalid UTF-8 instead of returning a different selector", async () => {
    await expect(boundedText(new Response(new Uint8Array([255])), 1)).rejects.toThrow(TypeError);
  });
});

describe("permission and committed quote", () => {
  it.each([
    refused,
    { status: 401, error: { code: "42501" } },
    { status: 200, data: { state: "unknown" } },
    { ...clear, status: 202 },
    { ...clear, data: { state: "clear", legibility_id: canonical } },
    ready,
  ])("failed preflight does not contact search or the shop (%#)", async (reply) => {
    h.rpc.mockResolvedValueOnce(reply);
    const stub = worker(Response.json(sampleRead(shop)));
    const r = await readProduct(config, shop);
    expect(r.envelope).toBeNull();
    expect(r.stamp.billable).toBe(false);
    expect(stub).not.toHaveBeenCalled();
    expect(h.permit).not.toHaveBeenCalled();
  });
  it.each([new RobotsDisallowedError(), new Error("policy missing")])(
    "stops before the worker on a denied or unreadable robots file",
    async (reason) => {
      h.permit.mockRejectedValueOnce(reason);
      const stub = worker(Response.json(sampleRead(shop)));
      const r = await readProduct(config, shop);
      expect(r.envelope).toBeNull();
      expect(stub).not.toHaveBeenCalled();
      expect(r.stamp).toMatchObject({ cost_usd: 0, worker_cost_complete: true });
      expect(h.permit).toHaveBeenCalledWith(shop.url);
    },
  );
  it("withholds after a preflight timeout", async () => {
    h.rpc.mockRejectedValueOnce(new Error("offline"));
    const stub = worker(Response.json(sampleRead(sampleCode)));
    expect((await readProduct(config, sampleCode)).status).toBe(502);
    expect(stub).not.toHaveBeenCalled();
  });
  it("binds a fresh losing UPSERT to the single durable ID and never changes a cache hit ID", async () => {
    for (const cached of [false, true]) {
      h.rpc.mockResolvedValueOnce(clear).mockResolvedValueOnce(ready);
      worker(Response.json(sampleRead(sampleCode, { cached })));
      const r = await readProduct(config, sampleCode);
      expect(r.stamp.billable).toBe(!cached);
      expect(r.envelope?.legibility_id ?? null).toBe(cached ? null : canonical);
      expect(r.stamp.legibility_id).toBe(cached ? null : canonical);
      expect(h.rpc).toHaveBeenLastCalledWith("verify_product_cache", {
        _cache_key: "gtin:" + sampleCode.gtin,
        _snapshot: expect.objectContaining({ confidence: 0.92, cached }),
      });
    }
    expect(h.permit).not.toHaveBeenCalled();
  });
  it.each([
    refused,
    clear,
    { status: 200, data: { state: "unconfirmed", legibility_id: null } },
    { ...ready, data: { state: "ready", legibility_id: "lg_wrong" } },
    { status: 503, error: { code: "TEMP" } },
  ])("withholds a missing, stale or newly blocked quote (%#)", async (reply) => {
    h.rpc.mockResolvedValueOnce(clear).mockResolvedValueOnce(reply);
    worker(Response.json(sampleRead(shop)));
    const r = await readProduct(config, shop);
    expect(r).toMatchObject({
      envelope: null,
      stamp: {
        product_returned: null,
        billable: false,
        legibility_id: null,
        request_id: null,
        method: null,
        confidence: null,
        calibration_version: null,
        cost_usd: 0.004,
        worker_cost_complete: true,
      },
    });
  });
  it("refuses a trusted direct result without a persisted worker ID", async () => {
    worker(Response.json({ ...sampleRead(shop), legibility_id: null }));
    const r = await readProduct(config, shop);
    expect(r.status).toBe(502);
    expect(r.envelope).toBeNull();
  });
  it("uses the exact worker key, retaining query encoding when no tracking parameter was removed", async () => {
    for (const [suffix, expected] of [
      ["?item=light%20blue#one", "?item=light%20blue"],
      ["?item=light%20blue&REF=first#two", "?item=light+blue"],
      ["?utm_campaign=test&FbClId=last&mc_eid=me&size=5", "?size=5"],
    ]) {
      const input = { url: shop.url + suffix };
      worker(Response.json(sampleRead(input)));
      const r = await readProduct(config, input);
      expect(r.status).toBe(200);
      expect(h.rpc).toHaveBeenCalledWith("verify_product_source", {
        _cache_key: "url:" + shop.url + expected,
        _snapshot: expect.objectContaining({ product: expect.anything() }),
      });
    }
  });
  it("checks a chosen page before exposing a name result, including a late takedown", async () => {
    const input = { name: "Wool Runner" };
    const raw = sampleRead(input);
    worker(Response.json(raw));
    expect((await readProduct(config, input)).envelope?.product?.title).toBe("Wool Runner");
    expect(h.permit).toHaveBeenCalledWith(raw.product!.url);
    expect(h.rpc).toHaveBeenCalledOnce();
    expect(h.rpc).toHaveBeenCalledWith("verify_product_cache", {
      _cache_key: "url:" + raw.product!.url,
      _snapshot: null,
    });
    h.rpc.mockResolvedValueOnce(refused);
    worker(Response.json(raw));
    expect((await readProduct(config, input)).status).toBe(403);
  });
  it("checks a distinct citation after redirect before releasing the original quote", async () => {
    const raw = sampleRead(shop);
    raw.sources[0].url = "https://shop.example/final";
    h.rpc
      .mockResolvedValueOnce(clear)
      .mockResolvedValueOnce({ ...ready, data: { ...ready.data, source_url: raw.sources[0].url } })
      .mockResolvedValueOnce(refused);
    worker(Response.json(raw));
    expect((await readProduct(config, shop)).status).toBe(403);
    expect(h.rpc).toHaveBeenCalledWith("verify_product_cache", {
      _cache_key: "url:https://shop.example/final",
      _snapshot: null,
    });
  });
  it("never creates identity or charges for an explicit low-confidence read", async () => {
    worker(Response.json(sampleRead(shop, { confidence: 0.6 })));
    const r = await readProduct(config, { ...shop, min_confidence: 0.5 });
    expect(r).toMatchObject({
      status: 200,
      envelope: { legibility_id: null, product: { title: "Wool Runner" } },
      stamp: { billable: false, legibility_id: null },
    });
    expect(h.rpc).toHaveBeenLastCalledWith("verify_product_source", {
      _cache_key: "url:" + shop.url,
      _snapshot: null,
    });
  });
});

it("does not disclose the reason a shop is restricted", () => {
  expect(readError("source_restricted").message).toMatch(/does not allow/);
  expect(readError("source_unconfirmed").message).toMatch(/could not confirm/);
});

describe("a previously saved product test", () => {
  it("keeps the original cache key when the displayed URL has equivalent encoding", async () => {
    const url = "https://shop.example/p?code=warm%20white";
    const saved = sampleRead({ url: url.replace("%20", "+") });
    const result = await reviewSavedRead({ url }, saved);
    expect(result).toMatchObject({ ok: true, envelope: saved });
    expect(h.rpc).toHaveBeenCalledWith(
      "verify_product_source",
      expect.objectContaining({ _cache_key: "url:" + url }),
    );
    expect(h.permit).not.toHaveBeenCalled();
  });
  it("checks cited aliases without contacting the source during a restore", async () => {
    const saved = sampleRead(shop);
    saved.sources[0].url = "https://www.shop.example/p";
    expect((await reviewSavedRead(shop, saved)).ok).toBe(true);
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.permit).not.toHaveBeenCalled();
    h.rpc.mockResolvedValueOnce(cacheReply({ _snapshot: saved })).mockResolvedValueOnce(refused);
    expect(await reviewSavedRead(shop, saved)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/removed|restricted/),
    });
  });
  it("handles a barcode and a genuine miss without inventing a product", async () => {
    const saved = sampleRead(sampleCode);
    expect(await reviewSavedRead(sampleCode, saved)).toMatchObject({ ok: true, envelope: saved });
    const miss = { ...sampleRead(shop, { confidence: 0.3 }), product: null };
    expect(await reviewSavedRead(shop, miss)).toMatchObject({ ok: true, envelope: miss });
  });
  it("refuses malformed, mismatched or expired reports before a readback", async () => {
    expect((await reviewSavedRead({ name: "Item" }, {})).ok).toBe(false);
    expect((await reviewSavedRead(shop, sampleRead(sampleCode))).ok).toBe(false);
    const at = new Date(Date.now() - 7 * 86400000).toISOString();
    expect(await reviewSavedRead(shop, sampleRead(shop, { at }))).toMatchObject({
      ok: false,
      message: expect.stringMatching(/expired/),
    });
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("fails closed when current evidence or the original ID cannot be confirmed", async () => {
    for (const reply of [ready, { status: 503, error: {} }, refused]) {
      h.rpc.mockResolvedValueOnce(reply);
      expect((await reviewSavedRead(sampleCode, sampleRead(sampleCode))).ok).toBe(false);
    }
  });
});

it("requires both worker settings and explains non-policy failures without diagnostics", () => {
  try {
    vi.stubEnv("LEGIBILITY_EXTRACTOR_TOKEN", "");
    vi.stubEnv("LEGIBILITY_EXTRACTOR_URL", "");
    expect(workerConfig()).toBe(null);
    vi.stubEnv("LEGIBILITY_EXTRACTOR_URL", config.url);
    expect(workerConfig()).toBe(null);
    vi.stubEnv("LEGIBILITY_EXTRACTOR_TOKEN", config.token);
    expect(workerConfig()).toEqual(config);
  } finally {
    vi.unstubAllEnvs();
  }
  expect(readError("invalid_worker_result", true).message).toContain(
    "exact product URL or barcode",
  );
  for (const reason of [
    "invalid_request",
    "invalid_worker_result",
    "upstream_unavailable",
  ] as const) {
    const explanation = readError(reason);
    expect(explanation.error).toBe(reason);
    expect(explanation.message).not.toContain(config.url);
  }
});

it("preserves a worker input refusal without returning its diagnostic body", async () => {
  worker(new Response("private detail", { status: 422 }));
  const answer = await readProduct(config, sampleCode);
  expect(answer).toMatchObject({
    status: 422,
    error: "invalid_request",
    envelope: null,
    stamp: { billable: false },
  });
  expect(JSON.stringify(answer)).not.toContain("private detail");
});

describe("the original destination of a cached URL", () => {
  const finalPage = "https://www.shop.example/final";
  const q = sampleRead(shop, { cached: true });
  const wasKnown = { ...clear, data: { ...clear.data, source_url: finalPage } };
  const bound = {
    ...ready,
    data: { state: "ready", legibility_id: q.legibility_id, source_url: finalPage },
  };
  it("enforces changed robots before dispatch and permits the restored alias once per page", async () => {
    h.rpc.mockResolvedValueOnce(wasKnown);
    h.permit.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new RobotsDisallowedError());
    const stub = worker(Response.json(q));
    expect(await readProduct(config, shop)).toMatchObject({
      status: 403,
      stamp: { billable: false },
      envelope: null,
    });
    expect(stub).not.toHaveBeenCalled();
    h.permit.mockClear();
    h.rpc.mockResolvedValueOnce(wasKnown).mockResolvedValueOnce(bound);
    expect(await readProduct(config, shop)).toMatchObject({
      status: 200,
      envelope: {
        cached: true,
        sources: [{ url: finalPage, method: "cache", fetched_at: q.as_of }],
      },
      snapshot: { cached: true, sources: q.sources },
    });
    expect(h.permit.mock.calls).toEqual([[shop.url], [finalPage]]);
    expect(h.rpc).toHaveBeenNthCalledWith(3, "verify_product_source", {
      _cache_key: "url:" + shop.url,
      _snapshot: expect.objectContaining({ history: false, source_url: null, cached: true }),
    });
  });
  it("never accepts a worker or saved cache hit with its own page citation", async () => {
    const claim = { ...q, sources: [{ ...q.sources[0], url: finalPage }] };
    worker(Response.json(claim));
    expect(await readProduct(config, shop)).toMatchObject({
      status: 502,
      error: "invalid_worker_result",
      envelope: null,
    });
    expect(await reviewSavedRead(shop, claim)).toMatchObject({ ok: false });
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("publishes no prior citation after the confirmation fails", async () => {
    h.rpc.mockResolvedValueOnce(wasKnown).mockResolvedValueOnce(clear);
    worker(Response.json(q));
    const result = await readProduct(config, shop);
    expect(result).toMatchObject({ status: 502, envelope: null, stamp: { billable: false } });
    expect(result).not.toHaveProperty("snapshot");
    expect(JSON.stringify(result)).not.toContain(finalPage);
  });
  it("checks a destination only discovered on the second database read", async () => {
    h.rpc.mockResolvedValueOnce(clear).mockResolvedValueOnce(bound);
    h.permit.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("unknown"));
    worker(Response.json(q));
    expect(await readProduct(config, shop)).toMatchObject({
      status: 502,
      stamp: { billable: false },
      envelope: null,
    });
    expect(h.permit).toHaveBeenLastCalledWith(finalPage);
  });
  it("refuses a missing, substituted, unrelated or unsafe binding", async () => {
    for (const target of [
      undefined,
      finalPage,
      "https://another.example/p",
      "https://shop.example/p?variant=2",
      "https://shop.example/p/variant/2",
      "https://shop.example/p?utm_id=one",
      "https://shop.example/p?token=secret",
      "http://shop.example/p",
    ]) {
      h.rpc
        .mockResolvedValueOnce(clear)
        .mockResolvedValueOnce({ ...bound, data: { ...bound.data, source_url: target } });
      worker(Response.json(sampleRead(shop)));
      expect(await readProduct(config, shop)).toMatchObject({
        status: 502,
        envelope: null,
        stamp: { billable: false },
      });
    }
    expect(h.permit.mock.calls.every(([url]) => url === shop.url)).toBe(true);
  });
  it("does not follow an unexpected URL from a barcode or alias check", async () => {
    h.rpc.mockResolvedValueOnce(wasKnown);
    const stub = worker(Response.json(sampleRead(sampleCode)));
    expect(await readProduct(config, sampleCode)).toMatchObject({ status: 502 });
    expect(stub).not.toHaveBeenCalled();
    expect(h.permit).not.toHaveBeenCalled();
  });
  it("can restore a matching cache receipt without another external access", async () => {
    h.rpc.mockResolvedValueOnce(bound);
    expect(await reviewSavedRead(shop, q)).toMatchObject({
      ok: true,
      envelope: {
        sources: [{ url: finalPage, method: "cache", fetched_at: q.as_of }],
      },
    });
    expect(q.sources[0].url).toBeNull();
    expect(h.rpc).toHaveBeenCalledWith("verify_product_source", {
      _cache_key: "url:" + shop.url,
      _snapshot: expect.objectContaining({ history: true, source_url: null, cached: true }),
    });
    expect(h.permit).not.toHaveBeenCalled();
  });
});

it("withholds priced reads, cache hits and saved results on a hold while preserving costs", async () => {
  vi.stubEnv("LEGIBILITY_HOLD_PRICED_RESULTS", "true");
  try {
    for (const cached of [false, true]) {
      const response = sampleRead(shop, { price: 42, cached });
      worker(Response.json(response));
      const result = await readProduct(config, shop);
      expect(result).toMatchObject({
        status: 502,
        error: "offer_unverified",
        envelope: null,
        stamp: {
          product_returned: null,
          billable: false,
          legibility_id: null,
          request_id: null,
          method: null,
          confidence: null,
          calibration_version: null,
          worker_cost_complete: true,
          cached,
          cost_usd: response.cost_usd,
        },
      });
      expect(readError("offer_unverified").message).toContain("No trusted read");
      expect(await reviewSavedRead(shop, response)).toMatchObject({
        ok: false,
        message: expect.stringMatching(/offer/i),
      });
    }
    worker(Response.json(sampleRead(sampleCode)));
    expect(await readProduct(config, sampleCode)).toMatchObject({
      status: 200,
      stamp: { billable: true },
    });
    expect(await reviewSavedRead(sampleCode, sampleRead(sampleCode))).toMatchObject({ ok: true });
  } finally {
    vi.unstubAllEnvs();
  }
});
