import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";

const h = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: h.from, rpc: h.rpc },
}));
import { orderRequest, orderSealedPage, proofDays, sealedPage } from "./sealed-order.server";
import { dollars, EVERY_DAY_CENTS, offersEveryDay } from "./sealed-order";

const url = "https://shop.example/lamp";
const id = "o".repeat(32);
const line = JSON.stringify({ at: "2027-04-01T05:30:00Z", price: 60 });
const kept = (n: number, sealed = true) =>
  Array.from({ length: n }, (_, i) => ({
    day: `2027-04-${String(i + 1).padStart(2, "0")}`,
    n: 0,
    shop: "shop.example",
    line,
    sale: null,
    sealed,
  }));
const proof = {
  day: "2027-04-01",
  n: 0,
  shop: "shop.example",
  line,
  words: [],
  row_list: "x\n",
  seal: "{}",
  stamp: "c3RhbXA=",
  stamped_at: "2027-04-01T05:41:00Z",
};
let days: unknown[], order: Record<string, unknown> | null, saves: unknown[], session: object;
const written: [string, unknown][] = [];
const fetched = vi.fn();

let clock = Date.parse("2027-04-03T09:00:00Z");
beforeEach(() => {
  // Each test starts a minute later, so one test's visits do not count against the next.
  vi.useFakeTimers({ toFake: ["Date"], now: (clock += 600_000) });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("LEGIBILITY_LOOKUP", "on");
  vi.stubEnv("STRIPE_SECRET_KEY", "synthetic-key");
  written.length = 0;
  days = kept(3);
  saves = [];
  order = {
    id,
    page: "shop.example/lamp",
    url,
    day: "2027-04-01",
    cents: 4900,
    session: "cs_test_1",
    paid_at: null,
    created_at: "2027-04-03T09:00:00+00:00",
  };
  session = {
    id: "cs_test_1",
    mode: "payment",
    client_reference_id: id,
    currency: "usd",
    amount_total: 4900,
    payment_status: "unpaid",
    url: "https://checkout.stripe.com/c/pay/cs_test_1",
  };
  const save = (kind: string) => (value: unknown) => {
    written.push([kind, value]);
    return query(saves.shift() ?? { error: null });
  };
  h.from.mockReset().mockImplementation(() => ({
    insert: save("insert"),
    update: save("update"),
    select: () => query({ status: 200, data: order ? [order] : [], error: null }),
  }));
  h.rpc.mockReset().mockImplementation(async (name: string) => ({
    status: 200,
    data: name === "kept_page" ? days : [proof],
    error: null,
  }));
  fetched.mockReset().mockImplementation(async () => Response.json(session));
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const buy = (day: string | null) => orderSealedPage({ url, day }, "https://legibility.io");

describe("buying a sealed page", () => {
  it("charges the stated price for one day and puts the page's address on Stripe's receipt", async () => {
    expect(await buy("2027-04-02")).toEqual({
      state: "open",
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
    });
    const [to, init] = fetched.mock.calls[0] as [string, RequestInit];
    expect(to).toBe("https://api.stripe.com/v1/checkout/sessions");
    const form = Object.fromEntries(init.body as URLSearchParams);
    const made = written[0][1] as { id: string; cents: number };
    expect(made).toMatchObject({ page: "shop.example/lamp", day: "2027-04-02", cents: 4900 });
    expect(form).toMatchObject({
      mode: "payment",
      client_reference_id: made.id,
      success_url: `https://legibility.io/sealed/${made.id}`,
      "line_items[0][price_data][unit_amount]": "4900",
    });
    expect(form["payment_intent_data[description]"]).toContain(form.success_url);
    expect(written[1]).toEqual(["update", { session: "cs_test_1" }]);
  });

  it("offers every day only when that costs less than one by one", async () => {
    expect(offersEveryDay(10)).toBe(false);
    expect(offersEveryDay(11)).toBe(true);
    expect(dollars(EVERY_DAY_CENTS)).toBe("$490");
    expect(await buy(null)).toEqual({ state: "nothing_to_sell" });
    days = kept(11);
    session = { ...session, amount_total: 49000 };
    expect(await buy(null)).toMatchObject({ state: "open" });
  });

  it("sells nothing that could not be proved, and nothing while it is closed", async () => {
    days = kept(3, false);
    expect(await buy("2027-04-01")).toEqual({ state: "nothing_to_sell" });
    vi.stubEnv("LEGIBILITY_LOOKUP", "");
    expect(await buy("2027-04-01")).toEqual({ state: "not_open" });
    vi.stubEnv("LEGIBILITY_LOOKUP", "on");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(await buy("2027-04-01")).toEqual({ state: "not_open" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("gives no payment link when any step failed", async () => {
    saves = [{ error: {} }];
    expect(await buy("2027-04-01")).toEqual({ state: "failed" });
    saves = [{ error: null }, { error: {} }];
    expect(await buy("2027-04-01")).toEqual({ state: "failed" });
    fetched.mockResolvedValueOnce(Response.json({}, { status: 402 }));
    expect(await buy("2027-04-01")).toEqual({ state: "failed" });
    session = { ...session, amount_total: 1 };
    expect(await buy("2027-04-01")).toEqual({ state: "failed" });
    session = { ...session, amount_total: 4900, url: null };
    expect(await buy("2027-04-01")).toEqual({ state: "failed" });
  });

  it("takes a public page and a real day only", () => {
    expect(orderRequest.safeParse({ url, day: "2027-04-01" }).success).toBe(true);
    expect(orderRequest.safeParse({ url: "http://localhost/", day: null }).success).toBe(false);
    expect(orderRequest.safeParse({ url, day: "2027-13-01" }).success).toBe(false);
  });
});

describe("opening a bought page", () => {
  it("opens once Stripe says it is paid, and writes that down", async () => {
    session = { ...session, payment_status: "paid" };
    expect(await sealedPage(id)).toMatchObject({
      state: "paid",
      url,
      days: [{ day: "2027-04-01", price: 60 }],
    });
    expect(fetched.mock.calls[0][0]).toBe("https://api.stripe.com/v1/checkout/sessions/cs_test_1");
    expect(written).toEqual([["update", { paid_at: expect.any(String) }]]);
    expect(await proofDays(id, null)).toEqual([proof]);
    expect(h.rpc).toHaveBeenLastCalledWith("kept_proof", {
      _page: "shop.example/lamp",
      _day: "2027-04-01",
      _after: null,
    });
  });

  it("opens every day it was bought for, without asking Stripe again", async () => {
    order = { ...order, day: null, paid_at: "2027-04-05T00:00:00Z" };
    days = kept(9);
    expect(await sealedPage(id)).toMatchObject({ state: "paid", days: { length: 3 } });
    h.rpc.mockResolvedValueOnce({
      status: 200,
      data: [proof, { ...proof, day: "2027-04-04" }],
      error: null,
    });
    expect(await proofDays(id, null)).toEqual([proof]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("still opens when the payment could not be written down", async () => {
    session = { ...session, payment_status: "paid" };
    saves = [{ error: { code: "XX000" } }];
    expect(await sealedPage(id)).toMatchObject({ state: "paid" });
  });

  it("stays shut for an unpaid order, another order's payment or another price", async () => {
    for (const change of [
      {},
      { payment_status: "paid", client_reference_id: "other" },
      { payment_status: "paid", amount_total: 100 },
    ]) {
      session = { ...session, client_reference_id: id, amount_total: 4900, ...change };
      vi.setSystemTime(Date.now() + 60_000);
      expect(await sealedPage(id)).toEqual({ state: "unpaid", url });
    }
    expect(await proofDays(id, null)).toEqual([]);
    order = { ...order, session: null };
    expect(await sealedPage(id)).toEqual({ state: "unpaid", url });
  });

  it("asks Stripe about one order a few times a minute, however often its page is opened", async () => {
    const shown = [];
    for (let n = 0; n < 8; n++) shown.push((await sealedPage(id))?.state);
    expect(shown.slice(-2)).toEqual(["checking", "checking"]);
    expect(fetched).toHaveBeenCalledTimes(6);
  });

  it("says it is checking when Stripe does not answer, and finds nothing for another address", async () => {
    fetched.mockRejectedValue(new Error("down"));
    expect(await sealedPage(id)).toEqual({ state: "checking" });
    order = null;
    expect(await sealedPage(id)).toBeNull();
    expect(await sealedPage("short")).toBeNull();
    expect(await proofDays("short", null)).toEqual([]);
  });
});
