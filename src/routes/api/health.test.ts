import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "./health";

const endpoint = "https://worker.example/extract";
const healthy = { ok: true, service: "legibility-worker", version: "0.1.0" };
const probe = (Route.options as { server: { handlers: { GET(): Promise<Response> } } }).server
  .handlers.GET;

beforeEach(() => {
  vi.stubEnv("LEGIBILITY_EXTRACTOR_URL", endpoint);
  vi.stubEnv("LEGIBILITY_EXTRACTOR_TOKEN", "fixture");
  vi.stubEnv("LEGIBILITY_HOLD_PRICED_RESULTS", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("service health", () => {
  it("only calls the health route and never sends the extractor token", async () => {
    const fetch = vi.fn(async () => Response.json(healthy));
    vi.stubGlobal("fetch", fetch);
    const reply = await probe();
    expect(reply.status).toBe(200);
    expect(reply.headers.get("cache-control")).toBe("no-store");
    expect(await reply.json()).toMatchObject({ status: "ok", checks: { worker: "ok" } });
    expect(fetch).toHaveBeenCalledWith(new URL("/health", endpoint), {
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
    vi.stubEnv("LEGIBILITY_EXTRACTOR_TOKEN", undefined);
    expect((await probe()).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("marks a held price service as degraded even when the worker is reachable", async () => {
    vi.stubEnv("LEGIBILITY_HOLD_PRICED_RESULTS", "true");
    vi.stubGlobal("fetch", async () => Response.json(healthy));
    const response = await probe();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      status: "degraded",
      checks: { worker: "ok", priced_results: "held" },
    });
  });
  it("requires a small, complete, positive reply from the correct service", async () => {
    for (const report of [
      new Response(null, { status: 204 }),
      new Response("private detail"),
      new Response("private detail", { headers: { "content-type": "application/json" } }),
      Response.json(null),
      Response.json({ ...healthy, service: "another" }),
      Response.json({ ...healthy, ok: "true" }),
      Response.json({ ...healthy, ok: false }),
      Response.json({ ...healthy, version: " " }),
      Response.json({ ...healthy, detail: "x".repeat(8192) }),
      Response.json(healthy, { status: 206 }),
    ]) {
      vi.stubGlobal("fetch", async () => report);
      const response = await probe();
      expect(response.status).toBe(503);
      const payload = await response.json();
      expect(payload).toMatchObject({ status: "degraded", checks: { worker: "down" } });
      expect(JSON.stringify(payload)).not.toContain("private detail");
    }
  });
});

it("distinguishes configured integrations from an actual payment or connectivity test", async () => {
  const fetcher = vi.fn(async () => Response.json(healthy));
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("STRIPE_SECRET_KEY", "offline-billing-fixture");
  const recipient = "0x" + "1".repeat(40);
  vi.stubEnv("X402_RECIPIENT", recipient);
  const res = await probe();
  const report = await res.json();
  expect(report.checks).toMatchObject({ billing: "configured", x402: "configured" });
  expect(JSON.stringify(report)).not.toMatch(/offline-billing-fixture|0x111/);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0]).toEqual([new URL("/health", endpoint), expect.any(Object)]);
});
