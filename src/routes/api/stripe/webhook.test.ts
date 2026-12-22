import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The webhook decides which plan a paying customer is on, and its status code decides whether
 * Stripe sends the event again. So a subscription it cannot read must never be stored as "free"
 * and answered with a 200: that would downgrade a customer who has just paid, for good.
 */

const SECRET = "whsec_synthetic";

const h = vi.hoisted(() => ({
  plan: { data: { id: "growth" }, error: null } as {
    data: { id: string } | null;
    error: { message: string } | null;
  },
  upserts: [] as Record<string, unknown>[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => h.plan }) }),
      upsert: async (row: Record<string, unknown>) => {
        h.upserts.push(row);
        return { error: null };
      },
    }),
  },
}));

async function deliver(type: string, object: Record<string, unknown>) {
  const body = JSON.stringify({ type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex");
  const mod = await import("./webhook");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = (mod.Route as any).options.server.handlers;
  return (await handlers.POST({
    request: new Request("https://legibility.io/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": `t=${t},v1=${v1}` },
      body,
    }),
  })) as Response;
}

const SUB = {
  id: "sub_1",
  customer: "cus_1",
  status: "active",
  items: { data: [{ price: { id: "price_growth" } }] },
  metadata: { user_id: "user-1" },
};
const CHECKOUT = { client_reference_id: "user-1", subscription: "sub_1" };

function stripeAnswers(body: unknown, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status })),
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.upserts.length = 0;
  h.plan = { data: { id: "growth" }, error: null };
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  process.env.STRIPE_SECRET_KEY = "synthetic";
});

describe("a completed checkout", () => {
  it("stores the plan the customer paid for", async () => {
    stripeAnswers(SUB);
    expect((await deliver("checkout.session.completed", CHECKOUT)).status).toBe(200);
    expect(h.upserts).toEqual([
      expect.objectContaining({ user_id: "user-1", plan_id: "growth", status: "active" }),
    ]);
  });

  it.each([
    ["Stripe answers with an error", { error: { message: "rate limited" } }, 429],
    ["the subscription carries no price", { ...SUB, items: { data: [] } }, 200],
  ])("asks for redelivery and stores nothing when %s", async (_what, body, status) => {
    stripeAnswers(body, status);
    expect((await deliver("checkout.session.completed", CHECKOUT)).status).toBe(500);
    expect(h.upserts).toEqual([]);
  });

  it("asks for redelivery when no plan has the price, or the lookup fails", async () => {
    stripeAnswers(SUB);
    h.plan = { data: null, error: null };
    expect((await deliver("checkout.session.completed", CHECKOUT)).status).toBe(500);
    h.plan = { data: null, error: { message: "down" } };
    expect((await deliver("checkout.session.completed", CHECKOUT)).status).toBe(500);
    expect(h.upserts).toEqual([]);
  });
});

describe("subscription changes", () => {
  it("does not downgrade on an update whose price matches no plan", async () => {
    h.plan = { data: null, error: null };
    expect((await deliver("customer.subscription.updated", SUB)).status).toBe(500);
    expect(h.upserts).toEqual([]);
  });

  it("still records a cancellation whose price is gone", async () => {
    h.plan = { data: null, error: null };
    const ended = { ...SUB, status: "canceled" };
    expect((await deliver("customer.subscription.deleted", ended)).status).toBe(200);
    expect((await deliver("customer.subscription.deleted", { ...ended, items: {} })).status).toBe(
      200,
    );
    expect(h.upserts.map((u) => u.plan_id)).toEqual(["free", "free"]);
  });
});
