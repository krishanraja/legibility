import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Route-level delivery tests. The actual price lookup, linking of owners,
// transactions, and quota effects are tested against PostgreSQL separately.
const secret = "fixture signing value";
const call = vi.hoisted(() => vi.fn());
const reviews = vi.hoisted(() => ({ insert: vi.fn(), read: vi.fn() }));
const evidence = vi.hoisted(() => ({ plan: vi.fn(), keep: vi.fn() }));
vi.mock("@/lib/api/evidence-billing.server", () => ({
  evidencePlan: evidence.plan,
  keepEvidencePlan: evidence.keep,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      upsert: (value: unknown, options: unknown) => ({
        abortSignal: () => reviews.insert(value, options),
      }),
      select: () => ({ eq: () => ({ abortSignal: () => ({ single: reviews.read }) }) }),
    }),
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => call(name, args, signal),
    }),
  },
}));
const user_id = "cb097317-3c67-4d2a-871a-c61229c438c3";
const customer = "cus_A";
const metadata = { user_id };
const sub = {
  id: "sub_A",
  object: "subscription",
  customer,
  livemode: false,
  metadata,
  status: "active",
  cancel_at_period_end: false,
  items: {
    data: [
      {
        price: { id: "price_growth" },
        current_period_start: 1800000000,
        current_period_end: 1802000000,
      },
    ],
  },
  latest_invoice: { id: "in_A", customer, status: "paid" },
};
const checkout = {
  id: "cs_A",
  customer,
  subscription: sub.id,
  mode: "subscription",
  payment_status: "paid",
  client_reference_id: user_id,
  metadata,
};
const payload = (type: string, object: unknown) =>
  JSON.stringify({ id: "evt_A", type, livemode: false, data: { object } });
const body = payload("checkout.session.completed", checkout);
async function deliver(raw = body, signatureKey = secret) {
  const t = Math.floor(Date.now() / 1000);
  const proof = createHmac("sha256", signatureKey)
    .update(t + "." + raw)
    .digest("hex");
  const { Route } = await import("./webhook");
  const request = new Request("https://legibility.io/api/stripe/webhook", {
    method: "POST",
    body: raw,
    headers: { "stripe-signature": "t=" + t + ",v1=" + proof },
  });
  const handlers = (
    Route.options as unknown as {
      server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } };
    }
  ).server.handlers;
  return handlers.POST({ request });
}
const read = vi.fn();
const fetchCursor = { data: { state: "fetch", cursor: 5 }, error: null };
const recorded = { data: { state: "recorded" }, error: null };
const retry = { data: { state: "retry" }, error: null };
const failed = { data: null, error: { message: "private diagnostic" } };

beforeEach(() => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.stubEnv("STRIPE_SECRET_KEY", "synthetic");
  vi.spyOn(console, "error").mockImplementation(() => {});
  read.mockReset().mockImplementation(async () => Response.json(sub));
  vi.stubGlobal("fetch", read);
  call
    .mockReset()
    .mockImplementation((_name, args) => (args._cursor === null ? fetchCursor : recorded));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the signed billing endpoint", () => {
  it("reads the current subscription and submits a plan reference for one named customer", async () => {
    expect((await deliver()).status).toBe(200);
    expect(read).toHaveBeenCalledWith(
      "https://api.stripe.com/v1/subscriptions/sub_A?expand[]=latest_invoice",
      expect.objectContaining({ redirect: "error", cache: "no-store" }),
    );
    expect(call).toHaveBeenLastCalledWith(
      "reconcile_billing",
      {
        _event_id: "evt_A",
        _kind: "checkout.session.completed",
        _resource_id: "cs_A",
        _cursor: 5,
        _snapshot: expect.objectContaining({
          customer,
          subscription: sub.id,
          user_id,
          price: "price_growth",
          status: "active",
        }),
      },
      expect.any(AbortSignal),
    );
    expect(call.mock.calls[0][2]).toBe(read.mock.calls[0][1].signal);
  });
  it("does not act on a bad signature, unparseable text, an oversized body or an unconfigured account", async () => {
    expect((await deliver(body, "invalid")).status).toBe(400);
    expect((await deliver("{")).status).toBe(400);
    expect((await deliver(" ".repeat(1024 * 1024 + 1))).status).toBe(413);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect((await deliver()).status).toBe(503);
    expect(call).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  it("does no work for an unrelated event and does not fetch Stripe twice for one receipt", async () => {
    expect((await deliver(payload("payment_intent.created", {}))).status).toBe(200);
    expect(call).not.toHaveBeenCalled();
    call.mockReturnValueOnce(recorded);
    expect((await deliver()).status).toBe(200);
    expect(read).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledOnce();
  });
  it.each([
    [429, { error: { message: "private diagnostic" } }],
    [200, {}],
    [200, { ...sub, metadata: {} }],
    [200, { ...sub, id: "sub_other" }],
  ])("never acknowledges an unverifiable subscription (%#)", async (status, result) => {
    read.mockResolvedValueOnce(Response.json(result, { status }));
    expect((await deliver()).status).toBe(500);
    expect(call).toHaveBeenCalledOnce();
  });
  it.each([body, payload("customer.subscription.updated", sub)])(
    "requires redelivery if a plan is missing or its lookup failed (%#)",
    async (raw) => {
      call.mockReturnValueOnce(fetchCursor).mockReturnValueOnce(failed);
      const result = await deliver(raw);
      expect(result.status).toBe(500);
      expect(await result.json()).toEqual({ error: "handler_failed" });
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
        /cus_A|sub_A|diagnostic|price_growth/,
      );
      expect(call).toHaveBeenCalledTimes(2);
    },
  );
  it("permits a verified cancellation with a missing or retired price, without a remote dependency", async () => {
    for (const items of [sub.items, undefined]) {
      const ended = { ...sub, items, status: "canceled" };
      expect((await deliver(payload("customer.subscription.deleted", ended))).status).toBe(200);
      expect(call.mock.calls.at(-1)![1]._snapshot.status).toBe("canceled");
    }
    expect(read).not.toHaveBeenCalled();
  });
  it("rereads the current record once on concurrent delivery, using the same deadline", async () => {
    call
      .mockReturnValueOnce(fetchCursor)
      .mockReturnValueOnce(retry)
      .mockReturnValueOnce({ data: { state: "fetch", cursor: 6 } })
      .mockReturnValueOnce(recorded);
    expect((await deliver()).status).toBe(200);
    expect(call.mock.calls.at(-1)![1]._cursor).toBe(6);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[0][1].signal).toBe(read.mock.calls[1][1].signal);
  });
  it("leaves a persistent race for provider retry", async () => {
    call.mockImplementation((_name, args) => (args._cursor === null ? fetchCursor : retry));
    expect((await deliver()).status).toBe(500);
    expect(call).toHaveBeenCalledTimes(4);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it.each([
    retry,
    failed,
    { data: { state: "recorded", mismatch: true } },
    { data: { state: "fetch", cursor: -1 } },
  ])("refuses a failed or invalid probe (%#)", async (failure) => {
    call.mockReturnValueOnce(failure);
    expect((await deliver()).status).toBe(500);
    expect(read).not.toHaveBeenCalled();
  });
});

it("requires a definite commit receipt before acknowledging the event", async () => {
  call.mockReturnValueOnce(fetchCursor).mockReturnValueOnce(fetchCursor);
  expect((await deliver()).status).toBe(500);
  expect(call).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledOnce();
});

it("requires a confirmed private review for operational exceptions", async () => {
  const kind = "charge.dispute.created";
  const notification = payload(kind, {
    id: "dp_1",
    customer: "cus_1",
    metadata: { email: "private@example.test" },
  });
  reviews.insert.mockResolvedValue({ error: null });
  reviews.read.mockResolvedValueOnce({ data: { kind }, error: null });
  expect((await deliver(notification)).status).toBe(200);
  expect(reviews.insert).toHaveBeenCalledWith(
    {
      stripe_event_id: "evt_A",
      kind,
      detail: "Check the dispute deadline and evidence in Stripe.",
    },
    { onConflict: "stripe_event_id", ignoreDuplicates: true },
  );
  for (const result of [failed, { data: null }, { data: { kind: "charge.refunded" } }]) {
    reviews.read.mockResolvedValueOnce(result);
    expect((await deliver(notification)).status).toBe(500);
  }
  reviews.insert.mockResolvedValueOnce(failed);
  expect((await deliver(notification)).status).toBe(500);
  expect(call).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});

describe("a notice about the evidence subscription", () => {
  const bought = { ...sub, metadata: { user_id, plan: "evidence" } };
  beforeEach(() => {
    evidence.plan.mockReset().mockResolvedValue(null);
    evidence.keep.mockReset().mockResolvedValue(undefined);
    read.mockImplementation(async () => Response.json(bought));
  });

  it("goes to the evidence plan and never to the API plans", async () => {
    expect((await deliver()).status).toBe(200);
    expect(evidence.keep).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ user_id, subscription: sub.id, status: "active", trial: false }),
      expect.any(AbortSignal),
    );
    // Only the question about an earlier receipt was asked of the API plans.
    expect(call).toHaveBeenCalledOnce();
  });

  it("asks Stripe again after reading the kept row", async () => {
    const order: string[] = [];
    evidence.plan.mockImplementation(async () => void order.push("row"));
    read.mockImplementation(async () => {
      order.push("stripe");
      return Response.json(bought);
    });
    await deliver();
    expect(order).toEqual(["stripe", "row", "stripe"]);
  });

  it("asks for redelivery when the plan was not kept or stopped being an evidence plan", async () => {
    evidence.keep.mockRejectedValueOnce(new Error("private diagnostic"));
    expect((await deliver()).status).toBe(500);
    read
      .mockImplementationOnce(async () => Response.json(bought))
      .mockImplementationOnce(async () => Response.json(sub));
    expect((await deliver()).status).toBe(500);
  });
});
