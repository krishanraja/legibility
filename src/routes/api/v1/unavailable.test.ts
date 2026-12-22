import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * When the database cannot be asked, a paying customer must not hear "unknown key" or "you have
 * used all 0 included calls". Every v1 route answers 503 with retry-after and reads nothing.
 * The real key and entitlement modules run here, over a database that answers with an error.
 */

const DOWN = { data: null, error: { code: "57P01", message: "terminating connection" } };
const KEY = { data: { id: "key-1", user_id: "user-1", first_client: "curl" }, error: null };

const h = vi.hoisted(() => ({ key: vi.fn(), rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ eq: () => ({ is: () => ({ maybeSingle: h.key }) }) }) }),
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
        name === "entitlement_check" ? DOWN : { data: null, error: null },
      );
      await expectUnavailable(await post(tool));
      expect(h.rpc).toHaveBeenCalledWith("entitlement_check", expect.anything());
    },
  );
});
