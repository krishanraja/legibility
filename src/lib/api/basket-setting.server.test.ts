import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), lookup: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
vi.mock("node:dns/promises", () => ({ lookup: h.lookup, default: { lookup: h.lookup } }));
import { BOT_UA } from "@/config/product";
import { Route } from "@/routes/api/basket";
import { settingShape } from "./basket-setting";
import { handleBasketSetting } from "./basket-setting.server";

const RULES = "User-agent: *\nDisallow: /basket\n";
const fetcher = vi.fn();
let caller = 0;
const ask = (body: unknown, ip = `198.51.100.${++caller}`) =>
  handleBasketSetting(
    new Request("https://legibility.io/api/basket", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const result = async (shop: string) => settingShape.parse(await (await ask({ shop })).json());
/** Answers each address in turn from a list of made-up files. */
const site = (files: Record<string, () => Response | Promise<Response>>) =>
  fetcher.mockImplementation((url: URL) => files[url.hostname]!());

beforeEach(() => {
  vi.stubEnv("LEGIBILITY_BASKET_CHECK", undefined);
  h.rpc.mockReset().mockResolvedValue({ status: 200, data: [], error: null });
  h.lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  vi.stubGlobal("fetch", fetcher.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/basket", () => {
  it("is shut when its switch is off, and is what the route runs", async () => {
    vi.stubEnv("LEGIBILITY_BASKET_CHECK", "off");
    const handlers = Route.options.server!.handlers as unknown as {
      POST: (a: { request: Request }) => Promise<Response>;
    };
    const request = new Request("https://legibility.io/api/basket", { method: "POST" });
    const res = await handlers.POST({ request });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_open", message: "This check is not open yet." });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reads the shop's settings file under our real name, and nothing else", async () => {
    site({ "shop.example": () => new Response(RULES) });
    const res = await ask({ shop: "shop.example/kettles/blue" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      shop: "shop.example",
      answer: "asks_all",
      covers: "basket",
      read_at: "https://shop.example/robots.txt",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe("https://shop.example/robots.txt");
    expect(init.headers.get("user-agent")).toBe(BOT_UA);
  });

  it("follows a move and says where the file was", async () => {
    site({
      "shop.example": () => Response.redirect("https://www.shop.example/robots.txt?from=old"),
      "www.shop.example": () => new Response(RULES),
    });
    expect(await result("shop.example")).toMatchObject({
      answer: "asks_all",
      read_at: "https://www.shop.example/robots.txt",
    });
  });

  it("tries the address with www. when the one typed has no settings", async () => {
    site({
      "shop.example": () => new Response(null, { status: 404 }),
      "www.shop.example": () => new Response(RULES),
    });
    expect((await result("shop.example")).answer).toBe("asks_all");
    site({ "www.shop.example": () => new Response(null, { status: 404 }) });
    expect(await result("www.shop.example")).toMatchObject({ answer: "does_not_ask", file: false });
  });

  it("does not say that there is no file when www. did not answer", async () => {
    const none = () => new Response(null, { status: 404 });
    site({ "shop.example": none, "www.shop.example": () => new Response(null, { status: 500 }) });
    expect((await result("shop.example")).why).toBe("no_answer");
    site({ "shop.example": none, "www.shop.example": () => new Response(null, { status: 403 }) });
    expect((await result("shop.example")).why).toBe("refused");
    site({
      "shop.example": () => new Response(null, { status: 403 }),
      "www.shop.example": () => new Response(null, { status: 500 }),
    });
    expect((await result("shop.example")).why).toBe("refused");
  });

  it("does not ask again at www. once the shop has turned us away", async () => {
    for (const status of [401, 402, 403, 429]) {
      fetcher.mockClear();
      site({
        "shop.example": () => new Response(null, { status }),
        "www.shop.example": () => new Response(RULES),
      });
      expect(await result("shop.example")).toMatchObject({ answer: "not_known", why: "refused" });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it("does not say that a shop is not there when it sends us to an address that is not", async () => {
    site({ "www.shop.example": () => Response.redirect("https://gone.example/robots.txt") });
    h.lookup.mockImplementation(async (host: string) => {
      if (host === "gone.example")
        throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      return [{ address: "93.184.216.34", family: 4 }];
    });
    expect((await result("www.shop.example")).why).toBe("no_answer");
  });

  it("keeps the first answer when there is no website at www.", async () => {
    site({ "shop.example": () => new Response(null, { status: 404 }) });
    h.lookup.mockImplementation(async (host: string) => {
      if (host.startsWith("www."))
        throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      return [{ address: "93.184.216.34", family: 4 }];
    });
    expect(await result("shop.example")).toMatchObject({ answer: "does_not_ask", file: false });
  });

  it.each([
    [() => new Response(null, { status: 403 }), "refused"],
    [() => new Response(null, { status: 401 }), "refused"],
    [() => new Response(null, { status: 429 }), "refused"],
    [() => new Response(null, { status: 402 }), "refused"],
    [() => new Response(null, { status: 202 }), "no_answer"],
    [() => new Response(null, { status: 503 }), "no_answer"],
    [() => new Response("<!doctype html><title>Shop</title>"), "not_settings"],
    [() => new Response("User-agent: * Disallow: /cart"), "not_settings"],
    [() => new Response(new Uint8Array([0x23, 0xe4, 0x0a])), "not_settings"],
    [() => new Response(`#${"a".repeat(2_000_001)}`), "not_settings"],
    [() => Promise.reject(new Error("reset")), "no_answer"],
  ])("says why it could not read the settings (%#)", async (answer, why) => {
    site({ "www.shop.example": answer });
    expect(await result("www.shop.example")).toMatchObject({ answer: "not_known", why });
  });

  it("says that there is no website there, and never asks an address that is not public", async () => {
    h.lookup.mockRejectedValue(Object.assign(new Error("not found"), { code: "ENOTFOUND" }));
    expect((await result("nothere.example")).why).toBe("no_site");
    h.lookup.mockResolvedValue([{ address: "10.0.0.7", family: 4 }]);
    expect((await result("inside.example")).why).toBe("no_site");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("opens no other page of the shop, and no other door", async () => {
    for (const next of [
      "https://www.shop.example/",
      "https://other.example/index.php/robots.txt?route=checkout/cart/add&product_id=5",
      "https://shop.xn--p1ai/robots.txt",
    ]) {
      site({ "www.shop.example": () => Response.redirect(next) });
      expect((await result("www.shop.example")).why).toBe("not_settings");
      expect(fetcher).toHaveBeenCalledTimes(1);
      fetcher.mockClear();
    }
    site({
      "www.shop.example": () => Response.redirect("https://www.shop.example:8443/robots.txt"),
    });
    expect((await result("www.shop.example")).why).toBe("no_answer");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("gives no result about a part of a left-out shop, or an address that leads to one", async () => {
    h.rpc.mockImplementation(async (_: string, { _shop }: { _shop: string }) => ({
      status: 200,
      data: _shop === "leftout.example" ? [{ hidden: true }] : [],
      error: null,
    }));
    expect((await result("uk.leftout.example")).answer).toBe("left_out");
    expect(fetcher).not.toHaveBeenCalled();
    site({
      "oldname.example": () =>
        Response.redirect(`https://www.leftout.example/robots.txt?${"a".repeat(4_100)}`),
    });
    expect(await result("oldname.example")).toMatchObject({
      answer: "left_out",
      shop: "oldname.example",
      read_at: null,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("gives no result about a shop that asked to be left out", async () => {
    h.rpc.mockResolvedValue({ status: 200, data: [{ hidden: true }], error: null });
    expect((await result("shop.example")).answer).toBe("left_out");
    h.rpc.mockResolvedValue({ status: 500, data: null, error: { message: "down" } });
    expect((await ask({ shop: "shop.example" })).status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ["not json", 400],
    ["null", 422],
    [{ shop: 7 }, 422],
    [{ shop: "a kettle shop" }, 422],
  ])("turns away what is not a shop's address (%#)", async (body, status) => {
    expect((await ask(body)).status).toBe(status);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("limits how many checks one visitor runs in a minute", async () => {
    site({ "www.shop.example": () => new Response(RULES) });
    for (let i = 0; i < 10; i++)
      expect((await ask({ shop: "www.shop.example" }, "203.0.113.5")).status).toBe(200);
    expect((await ask({ shop: "www.shop.example" }, "203.0.113.5")).status).toBe(429);
  });
});
