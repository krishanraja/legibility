import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import practice from "@/test/fixtures/adcp-practice-deal.json";

const h = vi.hoisted(() => ({ ask: vi.fn(), key: vi.fn() }));
vi.mock("./ask-agent.server", async (real) => ({
  ...(await real<typeof import("./ask-agent.server")>()),
  askAgent: h.ask,
}));
vi.mock("@/integrations/supabase/api-keys.server", () => ({ validateApiKey: h.key }));

import { Route as jwks } from "@/routes/[.]well-known.jwks[.]json";
import { Route as checkDealRoute } from "@/routes/api/v1/check_deal";
import { Route as checkTermsRoute } from "@/routes/api/v1/check_terms";
import { AgentUnanswered } from "./ask-agent.server";
import { answerDeal, LARGEST_DEAL } from "./deal-route.server";
import { LookupUnavailable } from "./unavailable";

type Handler = (ctx: { request: Request }) => Response | Promise<Response>;
const handler = (route: unknown, method: string) =>
  (route as { options: { server: { handlers: Record<string, Handler> } } }).options.server.handlers[
    method
  ];
let caller = 0;
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://legibility.io/api/v1/x", {
    method: "POST",
    headers: { "x-forwarded-for": `192.0.2.${++caller}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const send = async (route: unknown, body: unknown, headers?: Record<string, string>) => {
  const response = await handler(route, "POST")({ request: request(body, headers) });
  return { status: response.status, headers: response.headers, body: await response.json() };
};

const { order, delivery, usage } = practice;
const agreed = { deciding_count: "buyer" };
const seller = { url: "https://seller.example/mcp", token: "made-up-access" };
const key = { authorization: "Bearer lgk_made_up" };

beforeEach(() => {
  h.ask.mockReset();
  h.key.mockReset();
  const { privateKey } = generateKeyPairSync("ed25519");
  const text = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  vi.stubEnv("LEGIBILITY_SIGNING_KEY", text);
  vi.stubEnv("LEGIBILITY_DEALS", "on");
});
afterEach(() => vi.unstubAllEnvs());

describe("the two deal checks over the web", () => {
  it("are closed while the switch is off, and when nothing can be signed", async () => {
    vi.stubEnv("LEGIBILITY_DEALS", "");
    expect((await send(checkTermsRoute, {})).status).toBe(404);
    vi.stubEnv("LEGIBILITY_DEALS", "on");
    vi.stubEnv("LEGIBILITY_SIGNING_KEY", "");
    expect((await send(checkDealRoute, {})).body.error).toBe("not_open");
    const keys = await handler(jwks, "GET")({ request: request("") });
    expect(await keys.json()).toEqual({ keys: [] });
  });

  it("check the terms and then the deal, with no account", async () => {
    const terms = await send(checkTermsRoute, { adcp: { order, agreed } });
    expect(terms.status).toBe(200);
    expect(terms.headers.get("cache-control")).toBe("no-store");
    const answer = await send(checkDealRoute, {
      terms: terms.body.terms,
      reports: { adcp: { delivery, usage } },
    });
    expect(answer).toMatchObject({ status: 200, body: { lines: [{ gap_percent: "15.00" }] } });
    expect(h.key).not.toHaveBeenCalled();
    const keys = await handler(jwks, "GET")({ request: request("") });
    expect((await keys.json()).keys).toHaveLength(1);
  });

  it("say what to send instead", async () => {
    expect(await send(checkTermsRoute, "{")).toMatchObject({ status: 400 });
    expect(await send(checkTermsRoute, " ".repeat(LARGEST_DEAL + 1))).toMatchObject({
      status: 400,
    });
    expect(await send(checkTermsRoute, {})).toMatchObject({
      status: 422,
      body: { error: "invalid_request" },
    });
    expect(await send(checkDealRoute, {})).toMatchObject({ status: 422 });
    expect(
      await send(checkDealRoute, { terms: "x", reports: { adcp: { delivery } } }),
    ).toMatchObject({ status: 422, body: { error: "cannot_compare" } });
    expect((await handler(checkDealRoute, "GET")({ request: request("") })).status).toBe(405);
  });

  it("slow one caller down", async () => {
    const same = { "x-forwarded-for": "198.51.100.7" };
    for (let i = 0; i < 30; i++) await send(checkTermsRoute, {}, same);
    expect((await send(checkTermsRoute, {}, same)).status).toBe(429);
  });
});

describe("asking the seller's agent", () => {
  const terms = { adcp: { seller, media_buy_id: order.media_buy_id, agreed } };

  it("needs an account, so that nobody can use us to pester a stranger", async () => {
    h.key.mockResolvedValue(null);
    expect(await send(checkTermsRoute, terms)).toMatchObject({
      status: 401,
      body: { error: "unauthorized" },
    });
    const reports = {
      adcp: { seller, start_date: "2026-11-01", end_date: "2026-12-01", usage },
    };
    expect((await send(checkDealRoute, { terms: "x", reports })).status).toBe(401);
    expect(h.ask).not.toHaveBeenCalled();
  });

  it("is done for an account", async () => {
    h.key.mockResolvedValue({ userId: "u", keyId: "k" });
    h.ask.mockResolvedValueOnce([{ media_buys: [order] }]);
    const answer = await send(checkTermsRoute, terms, key);
    expect(answer.body.source).toEqual({ from: "seller_agent", host: "seller.example" });
    expect(h.key).toHaveBeenCalledWith("lgk_made_up", { client: null });
    h.ask.mockResolvedValueOnce([delivery]);
    const reports = {
      adcp: { seller, start_date: "2026-11-01", end_date: "2026-12-01", usage },
    };
    const deal = await send(checkDealRoute, { terms: answer.body.terms, reports }, key);
    expect(deal.body.reports.seller.from).toBe("seller_agent");
  });

  it("says when the seller did not answer, and when we could not look the account up", async () => {
    h.key.mockResolvedValue({ userId: "u", keyId: "k" });
    h.ask.mockRejectedValue(new AgentUnanswered("The seller's agent could not be reached."));
    expect(await send(checkTermsRoute, terms, key)).toMatchObject({
      status: 502,
      body: { error: "seller_unanswered" },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.key.mockRejectedValue(new LookupUnavailable("key", undefined));
    expect((await send(checkTermsRoute, terms, key)).status).toBe(503);
  });

  it("does not hide a fault of our own", async () => {
    h.key.mockResolvedValue({ userId: "u", keyId: "k" });
    h.ask.mockRejectedValue(new TypeError("ours"));
    await expect(answerDeal("check_terms", terms, request({}, key))).rejects.toThrow("ours");
  });
});
