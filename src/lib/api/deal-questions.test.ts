import { Ajv2020 } from "ajv/dist/2020";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import practice from "@/test/fixtures/adcp-practice-deal.json";
import { dealQuestion, termsQuestion, whatIsWrong } from "./deal-questions";
import { CHECK_DEAL, CHECK_TERMS } from "./deal-tools";
import { overclaims } from "./mcp-tools";

const { order, delivery, usage } = practice;
const wrong = (question: z.ZodType, raw: unknown) => whatIsWrong(question.safeParse(raw).error!);
const line = { line: "a", unit: "calls", currency: "USD" };

describe("what is wrong with a question", () => {
  it("names the field, in the form the caller was closest to", () => {
    expect(wrong(termsQuestion, { lines: [{ ...line, currency: "dollars" }] })).toMatch(
      /^lines\.0\.currency: /,
    );
    const priced = { ...order, packages: [{ package_id: "pkg-1", budget: "a lot" }] };
    expect(wrong(termsQuestion, { adcp: { order: priced } })).toMatch(
      /^adcp\.order\.packages\.0\.budget: /,
    );
    const reports = { adcp: { delivery, usage: { ...usage, usage: [{ currency: "USD" }] } } };
    expect(dealQuestion.safeParse({ terms: "x", reports }).success).toBe(true);
    const bad = { adcp: { delivery, usage: { ...usage, usage: [{ currency: 5 }] } } };
    expect(wrong(dealQuestion, { terms: "x", reports: bad })).toMatch(
      /^reports\.adcp\.usage\.usage\.0\.currency: /,
    );
  });

  it("asks for one deal, in one form", () => {
    const either =
      "Send adcp, for an order in the advertising agents' format, or lines, for any other deal.";
    expect(wrong(termsQuestion, {})).toBe(either);
    expect(wrong(termsQuestion, { adcp: { order }, lines: [line] })).toBe(either);
    expect(wrong(termsQuestion, null)).toMatch(/^Invalid input/);
  });

  it("never repeats what was sent, which may be an access key", () => {
    const seller = { url: "http://made-up-access@seller.example", token: "" };
    const said = wrong(termsQuestion, { adcp: { seller, media_buy_id: "one" } });
    expect(said).toContain("adcp.seller.url");
    expect(said).not.toContain("made-up-access");
  });
});

describe("the agent tools", () => {
  it.each([
    [CHECK_TERMS, { adcp: { order } }, { adcp: {} }],
    [CHECK_TERMS, { lines: [line] }, { lines: [{}] }],
    [CHECK_DEAL, { terms: "x", reports: { adcp: { delivery, usage } } }, { terms: "x" }],
  ])("publish the same form the routes check (%#)", (tool, good, bad) => {
    const valid = new Ajv2020({ strict: false, validateFormats: false }).compile(tool.inputSchema);
    expect(tool.inputSchema.type).toBe("object");
    expect(valid(good)).toBe(true);
    expect(valid(bad)).toBe(false);
  });

  it("claim no more than they do, and only read", () => {
    for (const tool of [CHECK_TERMS, CHECK_DEAL]) {
      expect(overclaims(`${tool.title} ${tool.description}`)).toEqual([]);
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.description).toContain("Nothing you send is kept.");
    }
  });
});
