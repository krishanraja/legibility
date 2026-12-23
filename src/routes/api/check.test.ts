import { beforeEach, describe, expect, it, vi } from "vitest";

/** The free check fetches an address a stranger typed, so where a redirect leads matters. */

vi.mock("node:dns/promises", () => {
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  return { lookup, default: { lookup } };
});

async function checkResponse(domain: string): Promise<Response> {
  const mod = await import("./check");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request("https://legibility.io/api/check", {
      method: "POST",
      body: JSON.stringify({ domain }),
    }),
  });
}

async function check(domain: string) {
  return (await checkResponse(domain)).json();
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
                headers: { location: "https://www.shop.example/front?session=private" },
              })
            : new Response(PAGE, { headers: { "content-type": "text/html" } }),
      ),
    );
    expect(await check("shop.example")).toMatchObject({
      host: "shop.example",
      readable: true,
      http_status: 200,
      detail: "1 JSON-LD block (redirected to www.shop.example)",
    });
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
    expect(seen).toEqual(["trap.example"]);
  });
});

it.each([429, 503])(
  "stops before a page request on a robots policy outage (%s)",
  async (status) => {
    const fetcher = vi.fn(async () => new Response(null, { status }));
    vi.stubGlobal("fetch", fetcher);
    expect(await check("shop.example")).toMatchObject({
      readable: false,
      reason: "error",
      detail: expect.stringContaining("robots.txt"),
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

it("stops at the destination policy when a site redirects", async () => {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    seen.push(url.href);
    if (url.pathname === "/robots.txt") {
      return new Response(
        url.hostname === "shop.example" ? "" : "User-agent: *\nDisallow: /private",
      );
    }
    return url.hostname === "shop.example"
      ? Response.redirect("https://other.example/private")
      : new Response(PAGE, { headers: { "content-type": "text/html" } });
  });
  expect(await check("shop.example")).toMatchObject({
    reason: "robots_disallowed",
    readable: false,
  });
  expect(seen).toEqual([
    "https://shop.example/robots.txt",
    "https://shop.example/",
    "https://other.example/robots.txt",
  ]);
});

it("treats a truncated policy as unknown even if its first lines allow access", async () => {
  const fetcher = vi.fn(
    async () => new Response("User-agent: *\nAllow: /\n#" + " ".repeat(2_000_010)),
  );
  vi.stubGlobal("fetch", fetcher);
  expect(await check("large.example")).toMatchObject({
    reason: "error",
    detail: expect.stringContaining("robots.txt"),
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("limits bytes even when a large UTF-8 body has fewer than 32768 characters", async () => {
  const response = await check("🍎".repeat(9000));
  expect(response).toEqual({ error: "bad_request" });
});

it.each([200, 503, "timeout"] as const)(
  "dates a %s verdict after the page request crosses a second boundary",
  async (status) => {
    const start = Math.floor(Date.now() / 1000) * 1000 + 950;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start);
      vi.stubGlobal("fetch", async (url: URL) => {
        if (url.pathname === "/robots.txt") return new Response("");
        vi.setSystemTime(start + 90);
        if (status === "timeout") throw new DOMException("Timeout", "TimeoutError");
        return new Response(PAGE, { status, headers: { "content-type": "text/html" } });
      });
      const res = await checkResponse("clock.example");
      const verdict = await res.json();
      expect(res.status).toBe(200);
      expect(res.headers.get("date")).toBe(new Date(start + 90).toUTCString());
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(verdict.checked_at).toBe(new Date(start + 90).toISOString());
      expect(verdict.readable).toBe(status === 200);
      expect(verdict.reason).toBe(
        status === "timeout" ? "timeout" : status === 503 ? "error" : null,
      );
    } finally {
      vi.useRealTimers();
    }
  },
);

// Each direct call uses a documented test-network address. The limit must
// apply before parsing the body or starting a source request.
async function postRaw(body: string, address = "192.0.2.50") {
  const { Route } = await import("./check");
  const request = new Request("https://site.example.test/api/check", {
    method: "POST",
    headers: { "x-real-ip": address },
    body,
  });
  const { POST } = Route.options.server!.handlers as {
    POST: (args: { request: Request }) => Promise<Response>;
  };
  return POST({ request });
}

it.each([
  ["{", 400, "bad_request"],
  ["null", 400, "bad_request"],
  ['{"domain":3}', 400, "bad_request"],
  ['{"domain":"not a domain"}', 422, "bad_domain"],
] as const)("rejects invalid input %s without contacting a site", async (body, status, reason) => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const res = await postRaw(body);
  expect(res.status).toBe(status);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toMatchObject({ error: reason });
  expect(fetcher).not.toHaveBeenCalled();
});

it("limits an eleventh request, then admits a new attempt in the next window", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(Date.UTC(2026, 7, 17));
    const send = () => postRaw("null", "192.0.2.51");
    for (let i = 0; i < 10; i++) expect((await send()).status).toBe(400);
    const refused = await send();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(await refused.json()).toMatchObject({ error: "rate_limited" });
    vi.setSystemTime(Date.now() + 60_001);
    expect((await send()).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it.each(["incomplete", "unavailable"] as const)(
  "keeps an %s fetch distinct from missing markup",
  async (scenario) => {
    const fetcher = vi.fn(async (url: URL) => {
      if (url.pathname === "/robots.txt") return new Response("", { status: 200 });
      if (scenario === "unavailable") throw new TypeError("private fixture");
      return new Response("", { headers: { "content-type": "text/html" } });
    });
    vi.stubGlobal("fetch", fetcher);
    try {
      vi.stubEnv("CHECK_SIGNING_SECRET", "offline-check-fixture");
      const response = await postRaw('{"domain":"workshop.example"}');
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result).toMatchObject({
        readable: false,
        method: "none",
        reason: "error",
        signature: expect.any(String),
      });
      expect(result.detail).toContain(
        scenario === "incomplete" ? "complete page" : "reach the site",
      );
      expect(JSON.stringify(result)).not.toContain("private fixture");
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
