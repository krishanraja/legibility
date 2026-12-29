import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ seal: vi.fn(), read: vi.fn() }));
vi.mock("./capture.server", () => ({ sealCapture: h.seal }));
vi.mock("./permitted-page", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./permitted-page")>();
  return { ...actual, readPermittedPage: h.read };
});

import { handleDisputeCheck } from "./dispute-check.server";

let caller = 0;
const send = (body: unknown, ip = `203.0.113.${++caller}`) =>
  handleDisputeCheck(
    new Request("https://legibility.io/api/dispute", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const ok = {
  ok: true as const,
  id: "abcdefghijklmnopqrstuv",
  url: "https://legibility.io/evidence/abcdefghijklmnopqrstuv",
  sha256: "a".repeat(64),
  stamped_at: "2026-12-29T12:00:00.000Z",
  facts: {
    seen: {
      title: "Lamp",
      price: "£10",
      stock: null,
      shipping: null,
      returns: null,
      checkout: null,
    },
    agent: {
      title: "Lamp",
      price: "10",
      stock: null,
      shipping: null,
      returns: null,
      checkout: null,
      currency: null,
      availability: null,
    },
    disputes: [],
  },
  robots: { allowed: true, detail: "allowed" },
};

beforeEach(() => {
  h.seal.mockReset().mockResolvedValue(ok);
  h.read.mockReset();
});

describe("the free dispute check", () => {
  it("returns the comparison and the sealed snapshot", async () => {
    const res = await send({ url: "https://shop.example/lamp" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.snapshot.id).toBe(ok.id);
    expect((await send({ domain: "shop.example" })).status).toBe(200);
  });

  it("refuses a missing or private address and bad JSON", async () => {
    expect((await send({})).status).toBe(400);
    expect((await send({ url: "   " })).status).toBe(422);
    expect((await send({ url: "https://localhost/" })).status).toBe(422);
    expect((await send({ url: "not a host" })).status).toBe(422);
    expect((await send("not-json")).status).toBe(400);
    const huge = await handleDisputeCheck(
      new Request("https://legibility.io/api/dispute", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.200" },
        body: "x".repeat(2_000_000),
      }),
    );
    expect(huge.status).toBe(413);
  });

  it("keeps robots as the answer when sealing fails", async () => {
    h.seal.mockResolvedValue({
      ok: false,
      error: "unread",
      message: "robots.txt asks machines to skip this page. We stopped before requesting it.",
    });
    h.read.mockResolvedValue({
      status: 200,
      body: `<html><head><title>Shop</title><script type="application/ld+json">{"@type":"Organization","name":"Shop"}</script></head><body>${"words ".repeat(40)}</body></html>`,
      url: "https://shop.example/",
    });
    const failed = await send({ url: "https://shop.example/" });
    expect(failed.status).toBe(422);
    h.read.mockRejectedValue(new Error("down"));
    expect((await send({ url: "https://shop.example/" })).status).toBe(422);
    h.seal.mockResolvedValue({
      ok: false,
      error: "clock_unavailable",
      message: "The outside clock did not answer, so nothing was sealed. Try again.",
    });
    h.read.mockResolvedValue({
      status: 200,
      body: `<html><head><title>Shop</title></head><body>Shop £10</body></html>`,
      url: "https://shop.example/",
    });
    const unsealed = await send({ url: "https://shop.example/" });
    expect(unsealed.status).toBe(200);
    expect((await unsealed.json()).snapshot).toBeNull();
    h.read.mockRejectedValue(new Error("down"));
    expect((await send({ url: "https://shop.example/" })).status).toBe(503);
  });

  it("stops a caller who asks too often", async () => {
    let last = 200;
    for (let n = 0; n < 12; n++)
      last = (await send({ url: "https://shop.example/lamp" }, "198.51.100.9")).status;
    expect(last).toBe(429);
  });
});
