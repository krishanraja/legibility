import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";

const h = vi.hoisted(() => ({
  read: vi.fn(),
  stamp: vi.fn(),
  from: vi.fn(),
  worker: vi.fn(),
}));
vi.mock("./permitted-page", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./permitted-page")>();
  return { ...actual, readPermittedPage: h.read };
});
vi.mock("./outside-clock", () => ({ stampText: h.stamp }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.from } }));
vi.mock("./product-read.server", () => ({ workerConfig: h.worker }));

import {
  IncompletePageError,
  RobotsDisallowedError,
  RobotsUnavailableError,
} from "./permitted-page";
import { NotPublicError } from "./public-fetch";
import { getCapture, sealCapture } from "./capture.server";

const html = `<html><head><title>Lamp</title></head><body>Lamp £10 in stock</body></html>`;
const at = "2026-12-29T12:00:00.000Z";

beforeEach(() => {
  h.read
    .mockReset()
    .mockResolvedValue({ url: "https://shop.example/lamp", body: html, status: 200 });
  h.stamp.mockReset().mockResolvedValue({ reply: "c3RhbXA=", at });
  h.worker.mockReset().mockReturnValue(null);
  h.from.mockReset().mockReturnValue(query({ status: 201, error: null }));
});
afterEach(() => vi.unstubAllGlobals());

describe("sealing one capture", () => {
  it("refuses a private address", async () => {
    expect(await sealCapture("https://localhost/lamp", "check")).toMatchObject({
      error: "bad_url",
    });
  });

  it("stamps and keeps a public page", async () => {
    const got = await sealCapture("https://shop.example/lamp", "check");
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.sha256).toHaveLength(64);
  });

  it("names returns, delivery, terms and the homepage", async () => {
    h.read.mockResolvedValue({ url: "https://shop.example/returns", body: html, status: 200 });
    expect((await sealCapture("https://shop.example/returns", "daily")).ok).toBe(true);
    h.read.mockResolvedValue({ url: "https://shop.example/shipping", body: html, status: 200 });
    expect((await sealCapture("https://shop.example/shipping", "daily")).ok).toBe(true);
    h.read.mockResolvedValue({ url: "https://shop.example/terms", body: html, status: 200 });
    expect((await sealCapture("https://shop.example/terms", "daily")).ok).toBe(true);
    h.read.mockResolvedValue({ url: "https://shop.example/", body: html, status: 200 });
    expect((await sealCapture("https://shop.example/", "daily")).ok).toBe(true);
    expect((await sealCapture("https://shop.example/lamp", "daily", "homepage")).ok).toBe(true);
  });

  it("asks the worker when it is configured", async () => {
    h.worker.mockReturnValue({ url: "https://worker.example/extract", token: "t" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ product: { title: "Lamp", price: { low: 10, currency: "GBP" } } }),
      ),
    );
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 502 })),
    );
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("down");
      }),
    );
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ product: { title: "Lamp", price: { low: 10 } } })),
    );
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ product: null })),
    );
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(true);
  });

  it("never seals an error page or a robot check", async () => {
    for (const status of [403, 404, 503]) {
      h.read.mockResolvedValue({ url: "https://shop.example/lamp", body: html, status });
      expect(await sealCapture("https://shop.example/lamp", "check", "product")).toMatchObject({
        ok: false,
        error: "unread",
        message: expect.stringContaining(`answered ${status}`),
      });
    }
    expect(h.from).not.toHaveBeenCalled();
  });

  it("stops when the page, the clock or the store fails", async () => {
    h.read.mockRejectedValue(new NotPublicError("no"));
    expect(await sealCapture("https://shop.example/lamp", "check")).toMatchObject({
      error: "not_public",
    });
    h.read.mockRejectedValue(new IncompletePageError("it was empty"));
    expect(await sealCapture("https://shop.example/lamp", "check")).toMatchObject({
      error: "unread",
    });
    h.read.mockRejectedValue(new RobotsDisallowedError());
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(false);
    h.read.mockRejectedValue(new RobotsUnavailableError());
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(false);
    h.read.mockRejectedValue(new Error("other"));
    expect((await sealCapture("https://shop.example/lamp", "check")).ok).toBe(false);
    h.read.mockResolvedValue({ url: "https://shop.example/lamp", body: html, status: 200 });
    h.stamp.mockRejectedValue(new Error("clock"));
    expect(await sealCapture("https://shop.example/lamp", "check")).toMatchObject({
      error: "clock_unavailable",
    });
    h.stamp.mockResolvedValue({ reply: "c3RhbXA=", at });
    h.from.mockReturnValue(query({ status: 500, error: { code: "x" } }));
    expect(await sealCapture("https://shop.example/lamp", "check")).toMatchObject({
      error: "not_kept",
    });
  });
});

describe("reading a kept capture", () => {
  it("returns a stored row and refuses a bad id", async () => {
    expect(await getCapture("no")).toBeNull();
    h.from.mockReturnValue(query({ status: 200, data: [], error: null }));
    expect(await getCapture("abcdefghijklmnopqrstuv")).toBeNull();
    const statement = JSON.stringify({
      v: 1,
      kind: "capture",
      id: "abcdefghijklmnopqrstuv",
    });
    h.from.mockReturnValue(
      query({
        status: 200,
        data: [
          {
            id: "abcdefghijklmnopqrstuv",
            statement,
            sha256: "a".repeat(64),
            stamp: "c3RhbXA=",
            stamped_at: at,
          },
        ],
        error: null,
      }),
    );
    expect((await getCapture("abcdefghijklmnopqrstuv"))?.id).toBe("abcdefghijklmnopqrstuv");
  });
});
