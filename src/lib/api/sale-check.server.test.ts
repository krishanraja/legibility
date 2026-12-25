import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LookupUnavailable } from "./unavailable";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
import { answerSale, handleCheckSale } from "./sale-check.server";

const line = JSON.stringify({ at: "2027-01-01T05:30:00Z", status: 200, price: 80 });
let kept: unknown, noted: unknown;
const ask = (query: string, ip = "198.51.100.7") =>
  handleCheckSale(
    new Request(`https://legibility.io/api/v1/check_sale?${query}`, {
      headers: { "x-forwarded-for": ip, "user-agent": "shopping-agent/2.1" },
    }),
  );
const page = "url=https%3A%2F%2Fwww.shop.example%2Flamp%2F%3Futm_source%3Dx";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("LEGIBILITY_SALE_ANSWER", "on");
  vi.stubEnv("EXPORT_ID_KEY", "synthetic");
  kept = {
    status: 200,
    data: [{ day: "2027-01-01", n: 4, shop: "shop.example", line, sale: null, sealed: true }],
    error: null,
  };
  noted = { error: null };
  h.rpc
    .mockReset()
    .mockImplementation(async (name: string) => (name === "kept_page" ? kept : noted));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/v1/check_sale", () => {
  it("answers without a key, and counts the question without the caller's address", async () => {
    const response = await ask(`${page}&was=80`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      page: "https://www.shop.example/lamp/",
      days_held: 1,
      earlier_price: { amount: 80, days_at_or_above: 1 },
    });
    expect(h.rpc.mock.calls[0]).toEqual(["kept_page", { _page: "shop.example/lamp" }]);
    const [name, note] = h.rpc.mock.calls[1];
    expect(name).toBe("note_sale_check");
    expect(note).toMatchObject({ _days: 1, _route: "rest", _client: "shopping-agent" });
    expect(note._caller).toMatch(/^[0-9a-f]{16,}$/);
    expect(JSON.stringify(note)).not.toContain("198.51.100.7");
  });

  it("still answers when the question could not be counted", async () => {
    vi.stubEnv("EXPORT_ID_KEY", "");
    noted = { error: {} };
    expect((await ask(page)).status).toBe(200);
    expect(h.rpc.mock.calls[1][1]._caller).toBeNull();
    h.rpc.mockImplementation(async (name: string) => {
      if (name === "kept_page") return kept;
      throw new Error("down");
    });
    expect((await ask(page)).status).toBe(200);
  });

  it("is not there while its switch is off", async () => {
    vi.stubEnv("LEGIBILITY_SALE_ANSWER", "");
    expect((await ask(page)).status).toBe(404);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses a question it cannot answer", async () => {
    for (const query of ["", "url=nonsense", `${page}&was=-1`, `${page}&other=1`]) {
      const response = await ask(query);
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ error: "invalid_request" });
    }
  });

  it("slows one caller down", async () => {
    const answers = [];
    for (let i = 0; i < 61; i++) answers.push((await ask("", "203.0.113.9")).status);
    expect(answers.at(59)).toBe(422);
    expect(answers.at(60)).toBe(429);
  });

  it("says it could not look, and never that it holds nothing, when the store is down", async () => {
    kept = { status: 500, data: null, error: { code: "XX000" } };
    await expect(
      answerSale({ url: "https://shop.example/lamp" }, "mcp", new Request("https://x.example")),
    ).rejects.toThrow(LookupUnavailable);
  });
});
