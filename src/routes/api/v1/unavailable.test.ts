import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * When the database cannot be asked, a paying customer must not hear "unknown key" or "you have
 * used all 0 included calls". Every v1 route answers 503 with retry-after and reads nothing.
 * The real key and entitlement modules run here, over a database that answers with an error.
 */

const DOWN = { data: null, error: { code: "57P01", message: "terminating connection" } };
const rate = [{ allowed: true, used: 0, lim: 60, reset_seconds: 60 }];
const row = {
  id: "3dd7ed98-287d-481c-a6c0-540a787bf824",
  user_id: "8d3004ce-c83e-4ba4-8e60-c5a320a56479",
  last_used_at: null,
  revoked_at: null,
};
const one = { status: 200, data: [row], error: null };
const KEY = one;

const h = vi.hoisted(() => ({ key: vi.fn(), rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ eq: () => ({ is: h.key }) }) }),
    rpc: h.rpc,
  },
}));

const BODIES = {
  read_product: { gtin: "8076800195057" },
  resolve_product: { name: "wool runner" },
  brief_product: { gtin: "8076800195057" },
  compare_products: { urls: ["https://a.example/p", "https://b.example/p"] },
  report_outcome: { request_id: "req-1", outcome: "purchased" },
};
const ROUTES = {
  read_product: () => import("./read_product"),
  resolve_product: () => import("./resolve_product"),
  brief_product: () => import("./brief_product"),
  compare_products: () => import("./compare_products"),
  report_outcome: () => import("./report_outcome"),
};
type Tool = keyof typeof BODIES;

async function post(tool: Tool): Promise<Response> {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching into the route object */
  const handlers = ((await ROUTES[tool]()).Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request(`https://legibility.io/api/v1/${tool}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer lgk_valid" },
      body: JSON.stringify(BODIES[tool]),
    }),
  });
}

const worker = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", worker);
  process.env.LEGIBILITY_EXTRACTOR_URL = "https://worker.example.test/extract";
  process.env.LEGIBILITY_EXTRACTOR_TOKEN = "worker-token-for-tests";
});

async function expectUnavailable(res: Response) {
  expect(res.status).toBe(503);
  expect(res.headers.get("retry-after")).toBe("5");
  expect((await res.json()).error).toBe("temporarily_unavailable");
  expect(worker).not.toHaveBeenCalled();
}

describe("v1 routes when the database does not answer", () => {
  it.each(Object.keys(BODIES) as Tool[])("%s: a failed key lookup is a 503", async (tool) => {
    h.key.mockResolvedValue(DOWN);
    await expectUnavailable(await post(tool));
  });

  it.each(["read_product", "resolve_product", "brief_product", "compare_products"] as Tool[])(
    "%s: a failed quota lookup is a 503, not a used-up quota",
    async (tool) => {
      h.key.mockResolvedValue(KEY);
      h.rpc.mockImplementation(async (name: string) =>
        name === "entitlement_check" ? DOWN : { status: 200, data: rate, error: null },
      );
      await expectUnavailable(await post(tool));
      expect(h.rpc).toHaveBeenCalledWith("entitlement_check", expect.anything());
    },
  );
});

const grant = {
  allowed: true,
  reason: "ok",
  plan_id: "free",
  used_billable: 3,
  included_calls: 1000,
  cost_spent_cents: 0.3,
};
it.each([
  ["incomplete", [{ allowed: true }]],
  ["truthy denial", [{ ...grant, allowed: "false" }]],
  ["duplicate", [grant, grant]],
  ["wrong shape", grant],
  ["negative", [{ ...grant, used_billable: -1 }]],
  ["over", [{ ...grant, used_billable: 1000 }]],
  ["conflicting", [{ ...grant, allowed: false }]],
  ["unexpected plan", [{ ...grant, plan_id: "unknown" }]],
])("an unverified grant fails before the worker (%s)", async (_, data) => {
  h.key.mockResolvedValue(KEY);
  h.rpc.mockImplementation(async (name: string) => ({
    status: 200,
    data: name === "entitlement_check" ? data : rate,
    error: null,
  }));
  await expectUnavailable(await post("read_product"));
});

it.each([
  DOWN,
  { status: 200, data: [{ allowed: true, used: 60, lim: 60, reset_seconds: 60 }], error: null },
  { status: 200, data: [], error: null },
])("fails closed for an unverified rate window", async (reply) => {
  h.key.mockResolvedValue(KEY);
  h.rpc.mockResolvedValue(reply);
  await expectUnavailable(await post("read_product"));
  expect(h.rpc).toHaveBeenCalledWith("rate_check", { _user_id: row.user_id });
  expect(h.rpc).toHaveBeenCalledTimes(1);
});

// A complete-looking row can arrive with a provisional status. No
// subsequent lookup and no paid work should follow an ambiguous reply.
it.each([
  ["free at the cost limit", { cost_spent_cents: 3000 }],
  ["false safety warning", { allowed: false, reason: "cost_fuse" }],
  [
    "quota takes precedence",
    { allowed: false, reason: "cost_fuse", cost_spent_cents: 3000, used_billable: 1000 },
  ],
  [
    "trial without usage",
    {
      plan_id: "trial",
      reason: "trial_used_up",
      allowed: false,
      cost_spent_cents: 0,
      used_billable: 0,
    },
  ],
])("refuses conflicting plan evidence before reservation (%s)", async (_, change) => {
  h.key.mockResolvedValue(KEY);
  h.rpc.mockImplementation(async (name: string) => ({
    error: null,
    status: 200,
    data: name === "entitlement_check" ? [{ ...grant, ...change }] : rate,
  }));
  await expectUnavailable(await post("read_product"));
  expect(h.rpc.mock.calls.map(([name]) => name)).toEqual(["rate_check", "entitlement_check"]);
});
it.each(["key", "rate_check", "entitlement_check", "reserve_product_read"])(
  "reports an unconfirmed %s lookup as temporary even with data",
  async (step) => {
    h.key.mockResolvedValue({ ...KEY, status: step === "key" ? 202 : 200 });
    h.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => ({
      error: null,
      status: name === step ? 202 : 200,
      data:
        name === "rate_check"
          ? rate
          : name === "entitlement_check"
            ? [grant]
            : { state: "reserved", delivery_id: args._delivery_id },
    }));
    await expectUnavailable(await post("read_product"));
    expect(h.rpc).toHaveBeenCalledTimes(
      ["key", "rate_check", "entitlement_check", "reserve_product_read"].indexOf(step),
    );
  },
);
it.each(["key", "rate_check", "entitlement_check", "reserve_product_read"])(
  "reports a lost %s reply as temporary",
  async (step) => {
    const failure = new Error("private connection detail");
    if (step === "key") h.key.mockRejectedValue(failure);
    else h.key.mockResolvedValue(KEY);
    h.rpc.mockImplementation(async (name: string) => {
      if (name === step) throw failure;
      return { status: 200, error: null, data: name === "rate_check" ? rate : [grant] };
    });
    await expectUnavailable(await post("read_product"));
  },
);

it.each([
  ["cost_fuse", { cost_spent_cents: 3000 }],
  ["quota_exceeded", { used_billable: 1000, cost_spent_cents: 3000 }],
  ["trial_used_up", { plan_id: "trial", cost_spent_cents: 0.01 }],
  ["trial_used_up", { plan_id: "trial", used_billable: 1000, cost_spent_cents: 0 }],
] as const)("keeps an actual %s denial actionable", async (reason, change) => {
  h.key.mockResolvedValue(KEY);
  h.rpc.mockImplementation(async (name: string) => ({
    error: null,
    status: 200,
    data: name === "entitlement_check" ? [{ ...grant, allowed: false, reason, ...change }] : rate,
  }));
  const response = await post("read_product");
  expect(response.status).toBe(402);
  expect((await response.json()).error).toBe(reason);
  expect(h.rpc).toHaveBeenCalledTimes(2);
  expect(worker).not.toHaveBeenCalled();
});

it.each([
  { cost_spent_cents: 2999.999 },
  { plan_id: "trial", cost_spent_cents: 3000 },
  { plan_id: "starter", used_billable: 1001, cost_spent_cents: 5000 },
  { plan_id: "growth", used_billable: 2000 },
])("defers a valid grant to the final database reservation (%#)", async (change) => {
  h.key.mockResolvedValue(KEY);
  h.rpc.mockImplementation(async (name: string) => ({
    status: 200,
    error: null,
    data:
      name === "rate_check"
        ? rate
        : name === "entitlement_check"
          ? [{ ...grant, ...change }]
          : { state: "busy" },
  }));
  const response = await post("read_product");
  expect(response.status).toBe(429);
  expect((await response.json()).error).toBe("allowance_busy");
  expect(h.rpc).toHaveBeenCalledTimes(3);
  expect(worker).not.toHaveBeenCalled();
});
