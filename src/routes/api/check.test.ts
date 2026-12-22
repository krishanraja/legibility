import { beforeEach, describe, expect, it, vi } from "vitest";

/** The free check fetches an address a stranger typed, so where a redirect leads matters. */

vi.mock("node:dns/promises", () => {
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  return { lookup, default: { lookup } };
});

async function check(domain: string) {
  const mod = await import("./check");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  const res = await handlers.POST({
    request: new Request("https://legibility.io/api/check", {
      method: "POST",
      body: JSON.stringify({ domain }),
    }),
  });
  return res.json();
}

const PAGE = `<html><head><title>Shop</title><script type="application/ld+json">
  {"@context":"https://schema.org","@type":"Organization","name":"Shop"}</script></head>
  <body>${"A shop that sells plain, readable things. ".repeat(40)}</body></html>`;

beforeEach(() => vi.unstubAllGlobals());

describe("/api/check redirects", () => {
  it("reads a site that redirects to its www name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL) =>
        url.pathname === "/robots.txt"
          ? new Response("", { status: 404 })
          : url.hostname === "shop.example"
            ? new Response(null, {
                status: 301,
                headers: { location: "https://www.shop.example/" },
              })
            : new Response(PAGE),
      ),
    );
    expect(await check("shop.example")).toMatchObject({ readable: true, http_status: 200 });
  });

  it("never fetches a private address a site redirects to, and says so", async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL) => {
        seen.push(url.hostname);
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        });
      }),
    );
    const verdict = await check("trap.example");
    expect(verdict).toMatchObject({ readable: false, reason: "error" });
    expect(verdict.detail).toContain("not on the public internet");
    expect(seen).toEqual(["trap.example", "trap.example"]);
  });
});
