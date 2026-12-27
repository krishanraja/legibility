import { describe, expect, it } from "vitest";
import { factsOf, plainReports, plainTerms, termsOf } from "./deal-lines";
import { matchLine, type Side, type Terms } from "./deal-match";

/** AI support, billed at $0.99 for each ticket the agent resolved, returns within 7 days out. */
const support = {
  line: "resolved_tickets",
  unit: "resolutions",
  rate: 0.99,
  currency: "USD",
  decides: "seller",
  counter: "the seller's own count",
  tolerance_percent: 2,
  window: "7 days without a return",
  window_closes_at: "2026-12-07T00:00:00Z",
  deadline_hours: 72,
  remedies: ["credit"],
};
const november = { start: "2026-11-01T00:00:00Z", end: "2026-12-01T00:00:00Z" };
const counted = (units: number) => ({
  units,
  final: true,
  finalized_at: "2026-12-08T00:00:00Z",
  window: "7 days without a return",
});
const check = (line: object) => {
  const terms = termsOf(plainTerms.parse([support]));
  const reports = plainReports.parse({ period: november, lines: [line] });
  const [facts] = factsOf(terms, reports);
  return matchLine(terms[0] as Terms & { decides: Side }, facts, new Date("2026-12-26T00:00:00Z"));
};

describe("a deal in no trade's rulebook", () => {
  it("is compared by the same rules", () => {
    const answer = check({
      line: "resolved_tickets",
      seller: counted(12_400),
      buyer: counted(11_532),
      billed: 12_276,
    });
    expect(answer).toMatchObject({
      verdict: "does_not_match",
      gap_percent: "7.00",
      payable_now: "11416.68",
      in_dispute: "859.32",
      over_billed: null,
      remedies: ["credit"],
    });
  });

  it("carries every term and every report across", () => {
    const [terms] = termsOf(
      plainTerms.parse([
        {
          ...support,
          per: 10,
          budget: 5,
          promised: 6,
          standards: [
            { metric: "reopened", threshold: 0.1, at_most: true, counted_by: "helpdesk.example" },
          ],
        },
      ]),
    );
    expect(terms).toMatchObject({
      per: 10,
      budget: 5,
      promised: 6,
      standards: [{ metric: "reopened", threshold: 0.1, ceiling: true }],
    });
    const other = { start: "2026-11-02T00:00:00Z", end: "2026-11-30T00:00:00Z" };
    const [facts] = factsOf(
      [terms],
      plainReports.parse({
        period: november,
        lines: [
          {
            line: "resolved_tickets",
            buyer: { units: 3, ...other },
            reported_rate: 2,
            measured: { reopened: 0.2 },
          },
        ],
      }),
    );
    expect(facts).toEqual({
      counts: {
        seller: null,
        buyer: { units: 3, final: false, finalizedAt: null, window: null, ...other },
      },
      reportedRate: 2,
      periodEnd: november.end,
      measured: { reopened: 0.2 },
      billed: null,
    });
  });

  it("leaves what nobody said empty", () => {
    const terms = termsOf(plainTerms.parse([{ line: "calls", unit: "calls", currency: "EUR" }]));
    expect(terms[0]).toEqual({
      line: "calls",
      unit: "calls",
      rate: null,
      per: 1,
      currency: "EUR",
      budget: null,
      promised: null,
      decides: null,
      counter: null,
      tolerancePercent: null,
      window: null,
      windowClosesAt: null,
      deadlineHours: null,
      remedies: [],
      standards: [],
    });
    const nothing = plainReports.parse({ period: november, lines: [{ line: "other" }] });
    expect(factsOf(terms, nothing)[0]).toMatchObject({
      counts: { seller: null, buyer: null },
      reportedRate: null,
      measured: {},
      billed: null,
    });
  });

  it("refuses a line named twice and a deal in two currencies", () => {
    expect(plainTerms.safeParse([support, support]).success).toBe(false);
    const euros = { ...support, line: "two", currency: "EUR" };
    expect(plainTerms.safeParse([support, euros]).success).toBe(false);
    const lines = [{ line: "a" }, { line: "a" }];
    expect(plainReports.safeParse({ period: november, lines }).success).toBe(false);
  });
});
