import { afterEach, describe, expect, it, vi } from "vitest";
import { openCheckout, verifiedPortal } from "./checkout.server";

const user = crypto.randomUUID(),
  id = crypto.randomUUID();
const ready = {
  state: "ready",
  id,
  plan: "starter",
  price: "price_starter",
  cents: 2900,
  current: true,
  canceled: null,
  session: null,
};
const saved = { state: "saved" };
const prior = { ...ready, session: "cs_first" };
const different = { ...prior, current: false, plan: "growth", price: "price_growth", cents: 19900 };
const price = {
  id: "price_starter",
  currency: "usd",
  type: "recurring",
  unit_amount: 2900,
  recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
};
const item = { quantity: 1, price };
const hosted = {
  id: "cs_first",
  object: "checkout.session",
  mode: "subscription",
  client_reference_id: user,
  currency: "usd",
  amount_subtotal: 2900,
  livemode: false,
  metadata: { user_id: user, attempt: id },
  subscription: null,
  line_items: { has_more: false, data: [item] },
  status: "open",
  url: "https://checkout.stripe.com/c/pay/cs_first#example",
  expires_at: Math.ceil(Date.now() / 1000) + 86400,
};
const replacement = crypto.randomUUID();
const fresh = { ...ready, id: replacement };
const replaced = {
  ...hosted,
  metadata: { ...hosted.metadata, attempt: replacement },
  id: "cs_next",
  url: "https://checkout.stripe.com/c/pay/cs_next",
};
const expired = { ...hosted, status: "expired", url: null };
const complete = { ...hosted, status: "complete", subscription: "sub_old", url: null };
const closed = { state: "unavailable" };
type Input = Parameters<typeof openCheckout>[0];
async function run(database: unknown[], provider: unknown[], params: Partial<Input> = {}) {
  const persist = vi.fn(async (_attempt: string | null, _session: string | null) =>
    database.shift(),
  );
  const stripe = vi.fn(async (_url: string, init: RequestInit) => {
    const output = provider.shift();
    if (output instanceof Response) return output;
    if (output === undefined) throw Error("Unexpected provider request");
    return Response.json(output);
  });
  vi.stubGlobal("fetch", stripe);
  const result = await openCheckout({
    user,
    plan: "starter",
    amount: 2900,
    origin: "https://fixture.invalid",
    secret: "sk_test_fixture",
    signal: AbortSignal.timeout(8000),
    persist,
    ...params,
  });
  return { result, writes: persist.mock.calls, calls: stripe.mock.calls };
}
afterEach(() => vi.unstubAllGlobals());

describe("release one verified checkout link", () => {
  it("binds the attempt to both the initial charge and later subscription events", async () => {
    const { result, calls, writes } = await run(
      [ready, saved],
      [{ ...hosted, customer_email: "Member@example.test" }],
      {
        email: "member@example.test",
      },
    );
    expect(result).toEqual({ state: "open", url: hosted.url });
    expect(writes).toEqual([
      [null, null],
      [id, hosted.id],
    ]);
    const [url, init] = calls[0];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "Idempotency-Key": "checkout-" + id },
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(Object.fromEntries(init.body as URLSearchParams)).toMatchObject({
      "metadata[attempt]": id,
      "metadata[user_id]": user,
      "subscription_data[metadata][user_id]": user,
      "line_items[0][price]": ready.price,
      "expand[]": "line_items",
      customer_email: "member@example.test",
    });
  });
  it("requires an exact current address on creation and confirms replacement of a previous address", async () => {
    const email = "current@example.test";
    const old = { ...hosted, customer_email: "former@example.test" };
    for (const mismatch of [
      old,
      hosted,
      { ...hosted, customer_email: null },
      { ...hosted, customer_email: 42 },
    ]) {
      expect((await run([ready, saved], [mismatch], { email })).result).toEqual(closed);
    }
    const prompt = await run([prior, saved], [old], { email });
    expect(prompt.result).toEqual({
      state: "replace",
      prior: id,
      plan: "starter",
      addressChanged: true,
    });
    expect(prompt.calls).toHaveLength(1);
    expect((await run([prior], [old])).result).toEqual(prompt.result);
    const result = await run(
      [prior, fresh, saved],
      [old, expired, { ...replaced, customer_email: email }],
      { email, replace: id },
    );
    expect(result.calls[1][0]).toMatch(/cs_first\/expire$/);
    expect(result.result).toEqual({ state: "open", url: replaced.url });
    expect((await run([prior, saved], [{ ...hosted, customer_email: null }])).result).toEqual({
      state: "open",
      url: hosted.url,
    });
  });
  it("rechecks a held session before resuming it", async () => {
    const { result, calls } = await run([prior, saved], [hosted]);
    expect(calls[0][1]).toMatchObject({ method: "GET", redirect: "error" });
    expect(result).toEqual({ state: "open", url: hosted.url });
  });
  it.each(["subscribed", "pending", "changed", "unavailable"])(
    "never contacts Stripe on %s",
    async (state) => {
      const { result, calls } = await run([{ state }], []);
      expect(result).toEqual({ state });
      expect(calls).toHaveLength(0);
    },
  );
  it("withholds on incomplete reservation or a superseded confirmation", async () => {
    for (const r of [
      null,
      {},
      saved,
      { ...ready, current: false },
      { ...ready, cents: 10 },
      { ...ready, plan: "growth" },
    ]) {
      expect((await run([r], [])).result).toEqual(closed);
    }
    expect((await run([prior], [], { replace: replacement })).result).toEqual({ state: "changed" });
  });
  it("refuses an unverified provider identity, origin, price or expiry", async () => {
    const quote = (changes: object) => ({
      line_items: { has_more: false, data: [{ ...item, price: { ...price, ...changes } }] },
    });
    for (const change of [
      { metadata: { ...hosted.metadata, user_id: replacement } },
      { metadata: { ...hosted.metadata, attempt: replacement } },
      { id: "cs_other" },
      { client_reference_id: replacement },
      { livemode: true },
      { currency: "eur" },
      { amount_subtotal: 198 },
      { line_items: { data: [], has_more: false } },
      { line_items: { has_more: false, data: [item, item] } },
      { line_items: { has_more: true, data: [item] } },
      { line_items: { has_more: false, data: [{ ...item, quantity: 2 }] } },
      quote({ id: "price_other" }),
      quote({ currency: "cad" }),
      quote({ unit_amount: 95 }),
      quote({ recurring: { ...price.recurring, interval: "year" } }),
      quote({ recurring: { ...price.recurring, usage_type: "metered" } }),
      { url: "https://checkout.stripe.com/c/pay/cs_other" },
      { url: "https://other.example/" },
      { url: "https://checkout.stripe.com@other.example/pay/cs_first" },
      { expires_at: 1000 },
    ]) {
      const { result, writes } = await run([prior, saved], [{ ...hosted, ...change }]);
      expect(result).toEqual(closed);
      expect(writes).toHaveLength(1);
    }
  });
  it("keeps any incomplete, lost or unreadable response private", async () => {
    for (const v of [
      new Response("Private details", { status: 403 }),
      new Response(null, { status: 500 }),
      new Response("bad json"),
      new Response("x".repeat(131073)),
      undefined,
    ]) {
      expect((await run([ready, saved], [v])).result).toEqual(closed);
    }
    for (const state of ["changed", "subscribed"]) {
      expect((await run([ready, { state }], [hosted])).result).toEqual({ state });
    }
    expect((await run([ready], [hosted])).result).toEqual(closed);
  });
  it("requires consent for switching, then verifies closure before the next request", async () => {
    const ask = await run([different], [hosted]);
    expect(ask.result).toEqual({ state: "replace", prior: id, plan: "growth" });
    expect(ask.calls).toHaveLength(1);
    for (const failure of [
      hosted,
      { ...expired, id: "cs_other" },
      new Response("conflict", { status: 400 }),
    ]) {
      const stop = await run([different], [hosted, failure], { replace: id });
      expect(stop.result).toEqual(closed);
      expect(stop.writes).toHaveLength(1);
    }
    const done = await run([different, fresh, saved], [hosted, expired, replaced], { replace: id });
    expect(done.result).toEqual({ state: "open", url: replaced.url });
    expect(done.calls[1][0]).toMatch(/cs_first\/expire$/);
    expect(done.calls[1][1]).toMatchObject({
      method: "POST",
      headers: { "Idempotency-Key": "expire-" + id },
    });
    expect(done.writes).toEqual([
      [null, null],
      [id, null],
      [replacement, replaced.id],
    ]);
  });
  it("waits on completed checkout until cancellation of that exact subscription", async () => {
    for (const canceled of [null, "sub_other"]) {
      expect((await run([{ ...prior, canceled }], [complete])).result).toEqual({
        state: "confirming",
      });
    }
    expect(
      (await run([{ ...prior, canceled: "sub_old" }, fresh, saved], [complete, replaced])).result,
    ).toEqual({ state: "open", url: replaced.url });
    expect((await run([prior, fresh, saved], [expired, replaced])).result).toEqual({
      state: "open",
      url: replaced.url,
    });
    expect((await run([prior, prior], [expired, expired])).result).toEqual(closed);
  });
});

describe("temporary customer portal links", () => {
  const url = "https://billing.stripe.com/p/session?secret=example";
  const portal = {
    url,
    object: "billing_portal.session",
    customer: "cus_example",
    livemode: false,
    return_url: "https://example.test/dashboard/billing",
  };
  const check = (r: Response) =>
    verifiedPortal(r, "sk_test_example", portal.customer, portal.return_url);
  it("matches the signed-in customer's grant and returns just the short-lived link", async () => {
    expect(await check(Response.json(portal))).toEqual({ url });
  });
  it("refuses another customer, a different environment and incomplete replies", async () => {
    for (const patch of [
      { customer: "cus_other" },
      { livemode: true },
      { return_url: "https://other.example/" },
      { object: "checkout.session" },
      { url: "https://other.example/" },
    ]) {
      expect(await check(Response.json({ ...portal, ...patch }))).toBeNull();
    }
    for (const response of [
      new Response("incomplete"),
      new Response("error", { status: 500 }),
      new Response(null, { status: 403 }),
    ]) {
      expect(await check(response)).toBeNull();
    }
  });
});
