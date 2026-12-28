import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LookupUnavailable } from "./unavailable";
import { visit } from "./shop-visit.test";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
import { answerCanBuy, frontPage, handleCanBuy, keepVisits } from "./shop-visit.server";

const five = visit(["open", "open", "open", "open", "open"]);
const ask = (query: string, ip = "198.51.100.9") =>
  handleCanBuy(
    new Request(`https://legibility.io/api/v1/can_buy?${query}`, {
      headers: { "x-forwarded-for": ip },
    }),
  );
const hand = (body: string) =>
  keepVisits(
    new Request("https://legibility.io/api/internal/visits", { method: "POST", body }),
    Date.parse("2026-12-27T00:00:00Z"),
  );

beforeEach(() => {
  vi.stubEnv("LEGIBILITY_VISITS", "on");
  h.rpc
    .mockReset()
    .mockResolvedValue({ status: 200, data: [{ visit: five, hidden: false }], error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/v1/can_buy", () => {
  it("is shut while its switch is off", async () => {
    vi.stubEnv("LEGIBILITY_VISITS", "off");
    const res = await ask("shop=shop.example");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: "not_open",
      message: "This answer is not open yet.",
    });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("answers for the shop, whatever page of it was sent", async () => {
    const res = await ask("shop=https%3A%2F%2Fwww.Shop.example%2Fp%2Fkettle");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      shop: "shop.example",
      visited: true,
      can_buy: "not_known",
    });
    expect(h.rpc).toHaveBeenCalledWith("shop_visit", { _shop: "shop.example" });
  });

  it("says so when the shop has not been visited", async () => {
    h.rpc.mockResolvedValue({ status: 200, data: [], error: null });
    expect(await (await ask("shop=other.example")).json()).toMatchObject({
      visited: false,
      can_buy: "not_known",
    });
  });

  it("does not answer about a shop that asked to be left out", async () => {
    h.rpc.mockResolvedValue({ status: 200, data: [{ visit: null, hidden: true }], error: null });
    expect(await (await ask("shop=shop.example")).json()).toMatchObject({
      visited: false,
      can_buy: "not_known",
      answer:
        "We do not give answers about shop.example. That says nothing about the shop, good or bad.",
    });
  });

  it("asks again for a shop it cannot make out, without looking anything up", async () => {
    for (const query of ["", "shop=localhost", "shop=shop.example&extra=1"]) {
      const res = await ask(query);
      expect(res.status).toBe(422);
      expect((await res.json()).error).toBe("invalid_request");
    }
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not pass on a visit the database holds in a form it cannot trust", async () => {
    h.rpc.mockResolvedValue({
      status: 200,
      data: [{ visit: { ...five, stopped: "price" } }],
      error: null,
    });
    await expect(answerCanBuy({ shop: "shop.example" })).rejects.toBeInstanceOf(LookupUnavailable);
  });

  it("slows one caller that asks too often", async () => {
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await ask("shop=shop.example", "198.51.100.77")).status;
    expect(last).toBe(429);
  });
});

describe("POST the shopper's visits", () => {
  it("keeps a batch whole and says how many were new", async () => {
    h.rpc.mockResolvedValue({ data: 1, error: null });
    const res = await hand(
      JSON.stringify({
        visits: [
          five,
          visit(["open", "shut"], { shop: "other.example", url: "https://other.example/p" }),
        ],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 2, kept: 1 });
    const [name, sent] = h.rpc.mock.calls[0]!;
    expect(name).toBe("keep_shop_visits");
    expect(sent._rows.map((r: { shop: string; at: string }) => [r.shop, r.at])).toEqual([
      ["shop.example", five.at],
      ["other.example", five.at],
    ]);
    expect(sent._rows[0].visit.facts).toEqual({ agentDoor: true, cookieBox: false });
  });

  it("refuses a batch it cannot read, with nothing kept", async () => {
    for (const body of [
      "not json",
      "{}",
      JSON.stringify({ visits: [] }),
      JSON.stringify({ visits: [{ ...five, stopped: "buy" }] }),
    ]) {
      const res = await hand(body);
      expect(res.status).toBe(422);
      expect((await res.json()).error).toBe("not_visits");
    }
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses a visit dated ahead of now, which would stay the shop's answer for good", async () => {
    const res = await keepVisits(
      new Request("https://legibility.io/api/internal/visits", {
        method: "POST",
        body: JSON.stringify({ visits: [{ ...five, at: "2999-01-01T00:00:00.000Z" }] }),
      }),
      Date.parse("2026-12-27T00:00:00Z"),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).message).toBe("A visit is dated in the future.");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("says so when the database did not keep them", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await hand(JSON.stringify({ visits: [five] }))).status).toBe(503);
    h.rpc.mockResolvedValue({ data: "odd", error: null });
    expect((await hand(JSON.stringify({ visits: [five] }))).status).toBe(503);
  });
});

describe("the record the front page is drawn from", () => {
  it("is nothing while the page is not open, and nothing is looked up", async () => {
    vi.stubEnv("LEGIBILITY_VISITS", "off");
    expect(await frontPage()).toBeNull();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("is the latest visit to every shop, by name, with the limits of the record", async () => {
    const other = visit(["open", "shut"], {
      shop: "a-shop.example",
      url: "https://a-shop.example/p",
    });
    h.rpc.mockResolvedValue({
      status: 200,
      data: [{ visit: five }, { visit: other }],
      error: null,
    });
    const page = await frontPage(Date.parse("2026-12-27T00:00:00Z"));
    expect(h.rpc).toHaveBeenCalledWith("shop_visits_latest");
    expect(page!.answers.map((a) => [a.shop, a.can_buy])).toEqual([
      ["a-shop.example", "no"],
      ["shop.example", "not_known"],
    ]);
    expect(page!.limits).toHaveLength(6);
    expect(page!.check).toBe(true);
  });

  it("leaves the basket check out once its switch is off", async () => {
    vi.stubEnv("LEGIBILITY_BASKET_CHECK", "off");
    expect((await frontPage())!.check).toBe(false);
  });

  it("waits when the database holds a visit it cannot trust", async () => {
    h.rpc.mockResolvedValue({
      status: 200,
      data: [{ visit: { ...five, stopped: "price" } }],
      error: null,
    });
    await expect(frontPage()).rejects.toBeInstanceOf(LookupUnavailable);
  });
});
