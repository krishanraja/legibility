import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import practice from "@/test/fixtures/adcp-practice-deal.json";

const h = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("./ask-agent.server", async (real) => ({
  ...(await real<typeof import("./ask-agent.server")>()),
  askAgent: h.ask,
}));

import { AgentUnanswered } from "./ask-agent.server";
import { DealProblem } from "./deal-adcp";
import { checkDeal, checkTerms } from "./deal-check.server";
import { dealQuestion, termsQuestion } from "./deal-questions";
import { opened, signed } from "./signing.server";

const { order, delivery, usage } = practice;
const BEFORE = new Date("2026-10-30T12:00:00Z");
const AFTER = new Date("2026-12-26T18:00:00Z");
const seller = {
  url: "https://seller.example/mcp",
  token: "made-up-access",
  account: { account_id: "acct_made_up" },
};
const agreed = {
  deciding_count: "buyer",
  prices: [{ package_id: "pkg-1", pricing_model: "cpm", rate: 15 }],
};
const terms = (raw: unknown, now = BEFORE) => checkTerms(termsQuestion.parse(raw), now);
const deal = (raw: unknown, now = AFTER) => checkDeal(dealQuestion.parse(raw), now);
/** The practice delivery with the one thing the test seller left out: that it is final. */
const final = structuredClone(delivery);
Object.assign(final.media_buy_deliveries[0], {
  is_final: true,
  finalized_at: "2026-12-05T00:00:00Z",
});

beforeEach(() => {
  h.ask.mockReset();
  const { privateKey } = generateKeyPairSync("ed25519");
  const key = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  vi.stubEnv("LEGIBILITY_SIGNING_KEY", key);
});
afterEach(() => vi.unstubAllEnvs());

describe("the terms, before the work", () => {
  it("names what the practice order left open, and signs what it was given", async () => {
    const answer = await terms({ adcp: { order } });
    expect(answer).toMatchObject({
      status: "open",
      source: { from: "caller" },
      given_at: BEFORE.toISOString(),
    });
    expect(answer.open.map(({ point }) => point)).toEqual(["price", "deciding_count"]);
    expect(opened("legibility-terms+jws", answer.terms)).toMatchObject({
      given_at: BEFORE.toISOString(),
      order: { media_buy_id: order.media_buy_id },
      lines: [{ line: "pkg-1", tolerancePercent: 10 }],
    });
    expect((await terms({ adcp: { order, agreed } })).status).toBe("settled");
  });

  it("asks the seller's own agent, and keeps its access out of the answer", async () => {
    h.ask.mockResolvedValue([{ media_buys: [{ ...order, media_buy_id: "another" }, order] }]);
    const answer = await terms({ adcp: { seller, media_buy_id: order.media_buy_id, agreed } });
    expect(h.ask).toHaveBeenCalledWith({ url: seller.url, token: seller.token }, [
      {
        tool: "get_media_buys",
        ask: { account: seller.account, media_buy_ids: [order.media_buy_id] },
      },
    ]);
    expect(answer.source).toEqual({ from: "seller_agent", host: "seller.example" });
    const everything = JSON.stringify([answer, opened("legibility-terms+jws", answer.terms)]);
    expect(everything).not.toContain(seller.token);
    expect(everything).not.toContain(seller.account.account_id);
  });

  it("says when the seller has no such order, or answers in no known form", async () => {
    const { account: _, ...plain } = seller;
    const ask = () => terms({ adcp: { seller: plain, media_buy_id: order.media_buy_id } });
    h.ask.mockResolvedValue([{ media_buys: [] }]);
    await expect(ask()).rejects.toThrow(`The seller's agent has no order ${order.media_buy_id}.`);
    h.ask.mockResolvedValue([{ message: "Certainly!" }]);
    await expect(ask()).rejects.toBeInstanceOf(AgentUnanswered);
  });
});

describe("the counts, after the work", () => {
  const signedTerms = async (now = BEFORE) => (await terms({ adcp: { order, agreed } }, now)).terms;

  it("answers the practice deal: what is owed now, what is disputed, and what was agreed", async () => {
    const bill = [{ package_id: "pkg-1", amount: 60_000 }];
    const sentInTime = structuredClone(usage);
    Object.assign(sentInTime.usage[0], { finalized_at: "2026-12-08T00:00:00Z" });
    const answer = await deal({
      terms: await signedTerms(),
      reports: { adcp: { delivery: final, usage: sentInTime, bill } },
    });
    expect(answer).toMatchObject({
      verdict: "does_not_match",
      currency: "USD",
      payable_now: "51000.00",
      in_dispute: "9000.00",
      over_billed: null,
      terms: { before_the_work: true, source: { from: "caller" } },
      reports: { seller: { from: "caller" }, buyer: { from: "caller" } },
    });
    expect(answer.lines[0].remedies).toEqual([
      "additional_delivery",
      "credit",
      "invoice_adjustment",
    ]);
    const { statement, read_it_at, ...said } = answer;
    expect(opened("legibility-deal+jws", statement)).toEqual(said);
    expect(read_it_at).toBe(`https://legibility.io/statement#${statement}`);
  });

  it("asks the seller for its own count, and says when terms came after the work", async () => {
    h.ask.mockResolvedValue([delivery]);
    const answer = await deal({
      terms: await signedTerms(AFTER),
      reports: {
        adcp: { seller, start_date: "2026-11-01", end_date: "2026-12-01", usage },
      },
    });
    expect(h.ask.mock.calls[0][1]).toEqual([
      {
        tool: "get_media_buy_delivery",
        ask: {
          account: seller.account,
          media_buy_ids: [order.media_buy_id],
          start_date: "2026-11-01",
          end_date: "2026-12-01",
        },
      },
    ]);
    expect(answer).toMatchObject({
      payable_now: null,
      in_dispute: null,
      terms: { before_the_work: false },
      reports: { seller: { from: "seller_agent", host: "seller.example" } },
    });
    expect(JSON.stringify(answer)).not.toContain(seller.token);
  });

  it("takes only terms it signed, and never a deal answer in their place", async () => {
    const reports = { adcp: { delivery: final, usage } };
    const token = await signedTerms();
    const refused = "We did not sign these terms, or they were changed.";
    await expect(deal({ terms: `${token}x`, reports })).rejects.toThrow(refused);
    const answer = await deal({ terms: token, reports });
    await expect(deal({ terms: answer.statement, reports })).rejects.toThrow(refused);
    expect(signed("other", {})).not.toBe(token);
  });

  it("will not guess whose count decides", async () => {
    const { terms: open } = await terms({ adcp: { order } });
    await expect(deal({ terms: open, reports: { adcp: { delivery } } })).rejects.toThrow(
      "Both sides have to settle that before the counts can be compared.",
    );
  });
});

describe("a deal in any other trade", () => {
  const period = { start: "2026-11-01T00:00:00Z", end: "2026-12-01T00:00:00Z" };
  const line = (name: string, rate: number, currency = "USD") => ({
    line: name,
    unit: "calls",
    rate,
    currency,
    decides: "seller",
    counter: "both",
    tolerance_percent: 1,
    deadline_hours: 72,
    remedies: ["credit"],
  });
  const count = (units: number) => ({ units, final: true, finalized_at: "2026-12-02T00:00:00Z" });
  const both = (name: string, units: number, billed?: number) => ({
    line: name,
    seller: count(units),
    buyer: count(units),
    ...(billed === undefined ? {} : { billed }),
  });

  it("adds the lines up to the cent, and totals nothing when a line is missing", async () => {
    const { status, terms: token } = await terms({ lines: [line("a", 0.1), line("b", 0.07)] });
    expect(status).toBe("settled");
    const whole = await deal({
      terms: token,
      reports: { period, lines: [both("a", 7), both("b", 11, 0.78)] },
    });
    expect(whole).toMatchObject({
      verdict: "does_not_match",
      payable_now: "1.47",
      in_dispute: "0.00",
      over_billed: "0.01",
    });
    // Nobody reported line b, so there is no total: a part of a bill is not the bill.
    const part = await deal({ terms: token, reports: { period, lines: [both("a", 7)] } });
    expect(part).toMatchObject({ verdict: "cannot_tell", payable_now: null, over_billed: null });
  });

  it("writes a total in a currency with no smaller coin", async () => {
    const { terms: token } = await terms({ lines: [line("a", 3, "JPY"), line("b", 4, "JPY")] });
    const reports = { period, lines: [both("a", 5), both("b", 6)] };
    expect(await deal({ terms: token, reports })).toMatchObject({
      verdict: "matches",
      payable_now: "39",
    });
  });

  it("refuses reports in another form, or for a line nobody agreed", async () => {
    const { terms: token } = await terms({ lines: [line("a", 1)] });
    await expect(deal({ terms: token, reports: { adcp: { delivery } } })).rejects.toBeInstanceOf(
      DealProblem,
    );
    await expect(
      deal({ terms: token, reports: { period, lines: [both("b", 1)] } }),
    ).rejects.toThrow("The terms have no line called b.");
  });
});
