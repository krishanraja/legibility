import { afterEach, expect, it, vi } from "vitest";
import {
  assertPermitted,
  RobotsDisallowedError,
  readPermittedPage,
  RobotsUnavailableError,
  IncompletePageError,
} from "./permitted-page";

vi.mock("node:dns/promises", () => {
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  return { lookup, default: { lookup } };
});
afterEach(() => vi.unstubAllGlobals());
const read = () =>
  readPermittedPage("https://shop.example/", { signal: AbortSignal.timeout(2000) });
const html = { "content-type": "text/html; charset=utf-8" };

it.each([
  [new Response(null, { status: 204 }), "the site answered 204"],
  // A robot check often arrives with 202 and a whole page of its own.
  [
    new Response('<script type="application/ld+json">{"@type":"Organization"}</script>', {
      status: 202,
      headers: html,
    }),
    "the site answered 202",
  ],
  [new Response("partial", { status: 206 }), "the site answered 206"],
  [new Response(null, { status: 304 }), "the site answered 304"],
  [new Response(null), "it was empty"],
  [new Response(" \n", { headers: html }), "it was empty"],
  [Response.json({ test: true }), "the answer was not a web page"],
  [new Response(" ".repeat(2_000_001), { headers: html }), "it was too long"],
] as const)("withholds incomplete or non-HTML content and says why (%#)", async (page, why) => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(page),
  );
  const stopped = await read().catch((error: unknown) => error);
  expect(stopped).toBeInstanceOf(IncompletePageError);
  expect((stopped as Error).message).toContain(why);
});
it.each(["<html>login</html>", "gateway unavailable", "User-Agent: "])(
  "stops on an unusable robots response (%#)",
  async (policy) => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(policy));
    vi.stubGlobal("fetch", fetcher);
    await expect(read()).rejects.toBeInstanceOf(RobotsUnavailableError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);
it("gives no answer when a site has far more rules and address than any real one", async () => {
  const page = `https://shop.example/${"a".repeat(9_000)}`;
  const get = vi
    .fn()
    .mockResolvedValueOnce(new Response(`User-agent: *\n${"Allow: /*b\n".repeat(6_000)}`))
    .mockResolvedValueOnce(Response.redirect(page));
  vi.stubGlobal("fetch", get);
  await expect(read()).rejects.toBeInstanceOf(RobotsUnavailableError);
  expect(get).toHaveBeenCalledTimes(2);
});
it("rechecks each path even when robots is cached on the same origin", async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(new Response("User-agent: *\nDisallow: /*?private"))
    .mockResolvedValueOnce(Response.redirect("https://shop.example/?private"));
  vi.stubGlobal("fetch", get);
  await expect(read()).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(2);
});
it("retains the HTTP status of a refusal", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(new Response(null, { status: 403 })),
  );
  await expect(read()).resolves.toMatchObject({ status: 403, body: "" });
});
it("accepts plain comment-only rules and a complete page", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("# ok"))
      .mockResolvedValueOnce(new Response("<html>OK</html>", { headers: html })),
  );
  await expect(read()).resolves.toMatchObject({ status: 200 });
});

it("checks policy on the actual path and query without downloading the product", async () => {
  const f = vi.fn(async () => new Response("User-agent: *\nDisallow: /item?region=uk"));
  vi.stubGlobal("fetch", f);
  await expect(assertPermitted("https://shop.example/item?region=uk#c")).rejects.toBeInstanceOf(
    RobotsDisallowedError,
  );
  await expect(assertPermitted("https://shop.example/item?region=us")).resolves.toBeUndefined();
  expect(f).toHaveBeenCalledTimes(2);
  expect(String(f.mock.calls[0].at(0))).toBe("https://shop.example/robots.txt");
});

it.each([
  "User-Agent: \rDisallow: /",
  "User-agent: # unnamed\nDisallow: /\nSitemap: https://shop.example/map.xml",
  "Sitemap: https://shop.example/map.xml\nDisallow: /",
  "User-agent: *\nDisallow:\u0000 /",
  new Uint8Array([...new TextEncoder().encode("User-agent: *\nDisallow: /"), 0xff]),
])("a damaged policy cannot grant access to either reader (%#)", async (rules) => {
  const request = vi.fn(async () => new Response(rules));
  vi.stubGlobal("fetch", request);
  await expect(read()).rejects.toBeInstanceOf(RobotsUnavailableError);
  await expect(assertPermitted("https://shop.example/item")).rejects.toBeInstanceOf(
    RobotsUnavailableError,
  );
  expect(request).toHaveBeenCalledTimes(2);
});
it.each([
  "Sitemap: https://shop.example/map.xml\r",
  "# blank\r\n# comment",
  "User-agent: *\t# comment\rAllow: /",
])("keeps legitimate policies readable (%#)", async (rules) => {
  const request = vi.fn(async () => new Response(rules));
  vi.stubGlobal("fetch", request);
  await expect(assertPermitted("https://shop.example/item")).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
});

it("transient server and permission failures cannot act as absent policies", async () => {
  for (const status of [202, 401, 402, 403, 429, 503]) {
    const request = vi.fn(async () => new Response("Unavailable", { status }));
    vi.stubGlobal("fetch", request);
    await expect(read()).rejects.toMatchObject({ status });
    await expect(read()).rejects.toBeInstanceOf(RobotsUnavailableError);
    expect(request).toHaveBeenCalledTimes(2);
  }
});

it("keeps a refused redirect on the policy path distinguishable from an outage", async () => {
  const request = vi.fn(async () => Response.redirect("https://localhost/robots.txt"));
  vi.stubGlobal("fetch", request);
  await expect(read()).rejects.toMatchObject({ name: "NotPublicError" });
  expect(request).toHaveBeenCalledTimes(1);
});
