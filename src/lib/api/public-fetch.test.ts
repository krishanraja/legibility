import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LookupFunction } from "node:net";
import { isPublicAddress, NotPublicError, publicFetch, publicPost } from "./public-fetch";

const h = vi.hoisted(() => ({ lookup: vi.fn(), close: vi.fn() }));
vi.mock("undici", () => ({
  Agent: class {
    constructor(readonly config: { connect: { lookup: LookupFunction } }) {}
    close = h.close;
  },
}));
vi.mock("node:dns/promises", () => ({ lookup: h.lookup, default: { lookup: h.lookup } }));

/** Answer each URL from a map; anything else is a test failure. */
function site(pages: Record<string, Response | string>) {
  const spy = vi.fn(async (url: URL, _init: RequestInit) => {
    const page = pages[url.toString()];
    if (page === undefined) throw new Error(`unexpected fetch of ${url}`);
    return typeof page === "string"
      ? new Response("moved", { status: 302, headers: { location: page } })
      : page;
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

let signal: AbortSignal;
beforeEach(() => {
  signal = new AbortController().signal;
  vi.unstubAllGlobals();
  h.lookup.mockReset();
  h.close.mockClear();
  h.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

describe("publicFetch", () => {
  it("follows an ordinary redirect to the page", async () => {
    const page = new Response("hello");
    const spy = site({
      "https://shop.example/": "https://www.shop.example/",
      "https://www.shop.example/": page,
    });
    expect(
      await publicFetch("https://shop.example/", { signal, headers: { "user-agent": "x" } }),
    ).toBe(page);
    expect(spy.mock.calls.every(([, init]) => init.redirect === "manual")).toBe(true);
  });

  it("follows a relative redirect, and returns a 3xx that names no location", async () => {
    const bare = new Response(null, { status: 304 });
    site({ "https://shop.example/": "/home", "https://shop.example/home": bare });
    expect(await publicFetch("https://shop.example/", { signal })).toBe(bare);
  });

  it.each([
    "http://169.254.169.254/latest/meta-data/",
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://localhost/",
    "http://db.internal/",
    "https://other.example:8080/",
    "ftp://other.example/",
    "http://user:pass@other.example:22/",
  ])("does not follow a redirect to %s", async (target) => {
    const spy = site({ "https://shop.example/": target });
    await expect(publicFetch("https://shop.example/", { signal })).rejects.toBeInstanceOf(
      NotPublicError,
    );
    expect(spy).toHaveBeenCalledOnce();
  });

  it("does not connect to a public name that resolves inside a private network", async () => {
    const spy = site({});
    h.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    await expect(publicFetch("https://rebind.example/", { signal })).rejects.toBeInstanceOf(
      NotPublicError,
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("keeps the caller's time limit while a name is being looked up", async () => {
    const spy = site({});
    h.lookup.mockReturnValue(new Promise(() => {}));
    const stop = new AbortController();
    const read = publicFetch("https://slow.example/", { signal: stop.signal });
    stop.abort();
    await expect(read).rejects.toThrow(/abort/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it("binds each Node connection to the inspected answers and the original domain", async () => {
    const second = "2606:2800:220:1:248:1893:25c8:1946";
    const answers = [
      { address: "93.184.216.34", family: 4 },
      { address: second, family: 6 },
    ];
    h.lookup.mockResolvedValueOnce(answers).mockResolvedValueOnce([answers[1]]);
    const spy = site({
      "https://shop.example/": "https://www.shop.example/",
      "https://www.shop.example/": new Response("ok"),
    });
    await publicFetch("https://shop.example/", {
      signal,
      headers: {
        cookie: "private",
        authorization: "private",
        accept: "text/html",
        "user-agent": "TestBot",
      },
    });
    expect(spy).toHaveBeenCalledTimes(2);
    for (const [index, [url, init]] of spy.mock.calls.entries()) {
      const { config } = (
        init as { dispatcher: { config: { connect: { lookup: LookupFunction } } } }
      ).dispatcher;
      const headers = new Headers(init.headers);
      expect(headers.has("cookie")).toBe(false);
      expect(headers.has("authorization")).toBe(false);
      expect(headers.get("user-agent")).toBe("TestBot");
      expect(headers.get("accept")).toBe("text/html");
      const first = answers[index];
      const result = vi.fn();
      config.connect.lookup(url.hostname, { all: true }, result);
      expect(result).toHaveBeenCalledWith(null, answers.slice(index));
      config.connect.lookup(url.hostname, {}, result);
      expect(result).toHaveBeenCalledWith(null, first.address, first.family);
      config.connect.lookup("different.example", {}, result);
      expect(result).toHaveBeenLastCalledWith(expect.any(NotPublicError), "");
    }
    expect(h.lookup).toHaveBeenCalledTimes(2);
    expect(h.close).toHaveBeenCalledTimes(2);
  });
  it("closes the Node dispatcher on a failed request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("failed")));
    await expect(publicFetch("https://shop.example/", { signal })).rejects.toThrow("failed");
    expect(h.close).toHaveBeenCalledOnce();
  });
  it("rejects invalid or inconsistent address records before connecting", async () => {
    const spy = site({});
    for (const row of [
      { address: "bad", family: 4 },
      { address: "8.8.8.8", family: 6 },
    ]) {
      h.lookup.mockResolvedValueOnce([row]);
      await expect(publicFetch("https://shop.example/", { signal })).rejects.toBeInstanceOf(
        NotPublicError,
      );
    }
    expect(spy).not.toHaveBeenCalled();
  });
  it.each([
    ["93.184.216.34", 4],
    ["2606:2800:220:1:248:1893:25c8:1946", 6],
  ] as const)(
    "pins Bun's transport to %s, preserving the authority and TLS name",
    async (address, family) => {
      vi.stubGlobal("Bun", {});
      h.lookup.mockResolvedValueOnce([{ address, family }]);
      const spy = vi.fn().mockResolvedValue(new Response("ok"));
      vi.stubGlobal("fetch", spy);
      await publicFetch("https://shop.example/item?a=2", { signal });
      const [url, opts] = spy.mock.calls[0];
      expect(url.hostname).toBe(family === 6 ? "[" + address + "]" : address);
      expect(url.pathname + url.search).toBe("/item?a=2");
      expect(opts.tls.serverName).toBe("shop.example");
      expect(opts.headers.get("host")).toBe("shop.example");
      expect(opts.redirect).toBe("manual");
      expect(opts.keepalive).toBe(false);
      expect(opts.signal).toBe(signal);
    },
  );
  it("gives up on a redirect loop", async () => {
    const spy = site({ "https://shop.example/": "https://shop.example/" });
    await expect(publicFetch("https://shop.example/", { signal })).rejects.toThrow(
      "too many redirects",
    );
    expect(spy).toHaveBeenCalledTimes(6);
  });

  it("copes with a redirect that carries no body", async () => {
    const page = new Response("ok");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/x" } }))
        .mockResolvedValueOnce(page),
    );
    expect(await publicFetch("https://shop.example/", { signal })).toBe(page);
  });
});

describe("isPublicAddress", () => {
  it.each(["93.184.216.34", "8.8.8.8", "2606:2800:220:1:248:1893:25c8:1946"])("%s is", (ip) =>
    expect(isPublicAddress(ip)).toBe(true),
  );
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.31.0.1",
    "192.168.1.1",
    "invalid",
    "3fff::1",
    "192.88.99.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::ffff:10.0.0.1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "2002:a00:1::1",
  ])("%s is not", (ip) => expect(isPublicAddress(ip)).toBe(false));
});

describe("publicPost", () => {
  const send = (address: string) =>
    publicPost(new URL(address), "{}", { signal, headers: { authorization: "Bearer made-up" } });

  it("sends the message and its headers to the address that was checked", async () => {
    const spy = site({ "https://seller.example/mcp": new Response("{}") });
    expect((await send("https://seller.example/mcp")).status).toBe(200);
    const [, init] = spy.mock.calls[0];
    expect(init).toMatchObject({ method: "POST", body: "{}", redirect: "manual" });
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer made-up");
  });

  it("returns a redirect instead of following it with the caller's access", async () => {
    const spy = site({ "https://seller.example/mcp": "https://elsewhere.example/mcp" });
    expect((await send("https://seller.example/mcp")).status).toBe(302);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each(["http://seller.example/mcp", "https://127.0.0.1/mcp"])("refuses %s", async (address) => {
    const spy = site({});
    await expect(send(address)).rejects.toBeInstanceOf(NotPublicError);
    expect(spy).not.toHaveBeenCalled();
  });
});
