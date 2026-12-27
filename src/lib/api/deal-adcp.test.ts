import { describe, expect, it } from "vitest";
import practice from "@/test/fixtures/adcp-practice-deal.json";
import { adcpFacts, adcpOrder, adcpReports, adcpTerms, DealProblem } from "./deal-adcp";
import { matchLine, type Facts, type Terms } from "./deal-match";
import { openPoints } from "./deal-terms";

const AT = new Date("2026-05-01T00:00:00Z");
const terms = {
  billing_measurement: {
    vendor: { domain: "campaignmanager.google.com" },
    max_variance_percent: 10,
    measurement_window: "post_sivt",
    finalization_deadline_hours: 240,
  },
  makegood_policy: { available_remedies: ["additional_delivery", "credit", "invoice_adjustment"] },
};
const march = { start: "2026-03-01T00:00:00Z", end: "2026-03-31T23:59:59Z" };

/** The worked example in AdCP 3.3.7, "Billing Authority", with the price it leaves unstated. */
const example = {
  order: {
    media_buy_id: "mb_q1_2026",
    currency: "USD",
    packages: [{ package_id: "pkg_001", measurement_terms: terms }],
  },
  delivery: {
    reporting_period: march,
    media_buy_deliveries: [
      {
        media_buy_id: "mb_q1_2026",
        is_final: true,
        finalized_at: "2026-04-08T18:00:00Z",
        by_package: [
          {
            package_id: "pkg_001",
            is_final: true,
            finalized_at: "2026-04-08T18:00:00Z",
            measurement_window: "post_sivt",
            impressions: 5_120_000,
            spend: 51_200,
          },
        ],
      },
    ],
  },
  usage: {
    reporting_period: march,
    usage: [
      {
        account: { account_id: "acct_acme_seller" },
        media_buy_id: "mb_q1_2026",
        currency: "USD",
        impressions: 5_040_000,
        vendor_cost: 50_400,
        final: true,
        finalized_at: "2026-04-09T14:32:00Z",
        measurement_window: "post_sivt",
      },
    ],
  },
  agreed: {
    deciding_count: "buyer",
    prices: [{ package_id: "pkg_001", pricing_model: "cpm", rate: 10 }],
    window_closes_at: "2026-04-03T00:00:00Z",
  },
};
type Loose = Record<string, unknown>;
type Line = Terms & Facts & { decides: "seller" | "buyer" };
/** Each package of a deal, its messages checked the way a caller's are. */
function linesOf({ order, agreed, ...reports }: Loose): Line[] {
  const deal = adcpOrder.parse({ order, ...(agreed ? { agreed } : {}) });
  const terms = adcpTerms(deal);
  const facts = adcpFacts(deal.order, terms, adcpReports.parse(reports));
  return terms.map((line, i) => ({ ...line, ...facts[i] }) as Line);
}
const match = (line: Line, at = AT) => matchLine(line, line, at);
/** The example with one part changed. */
function lines(change: (d: typeof example) => void = () => {}): Line[] {
  const copy = structuredClone(example);
  change(copy);
  return linesOf(copy);
}
const problem = (change: (d: typeof example) => void) => {
  try {
    lines(change);
  } catch (error) {
    expect(error).toBeInstanceOf(DealProblem);
    return (error as Error).message;
  }
  throw new Error("The deal was accepted.");
};

describe("the rulebook's own example", () => {
  it("reaches the rulebook's own answer", () => {
    const [line] = lines();
    expect(line).toMatchObject({
      unit: "impressions",
      per: 1000,
      rate: 10,
      reportedRate: null,
      decides: "buyer",
      tolerancePercent: 10,
      counter: "campaignmanager.google.com",
      window: "post_sivt",
      windowClosesAt: "2026-04-03T00:00:00Z",
      deadlineHours: 240,
      periodEnd: "2026-03-31T23:59:59Z",
      counts: { seller: { units: 5_120_000 }, buyer: { units: 5_040_000 } },
    });
    expect(match(line)).toMatchObject({
      verdict: "matches",
      gap_percent: "1.56",
      payable_now: "50400.00",
    });
  });

  it("puts a bill beside its package", () => {
    const [line] = lines((d) =>
      Object.assign(d, { bill: [{ package_id: "pkg_001", amount: 51_200 }] }),
    );
    expect(match(line)).toMatchObject({
      verdict: "does_not_match",
      over_billed: "800.00",
    });
  });
});

describe("a real practice deal with the public test seller", () => {
  const { order, delivery, usage } = practice;
  const [line] = linesOf({ order, delivery, usage, agreed: { deciding_count: "buyer" } });

  it("got no answer to its own gap from the seller", () => {
    expect(practice.answer_to_usage).toEqual({
      status: "completed",
      accepted: 1,
      adcp_version: "3.3",
    });
  });

  it("is told what is wrong and what is still missing", () => {
    const answer = match(line, new Date("2026-12-26T18:00:00Z"));
    expect(answer).toMatchObject({ gap_percent: "15.00", payable_now: null });
    expect(answer.findings.map(({ check, result }) => [check, result])).toEqual([
      ["price", "unknown"],
      ["final_count", "breach"],
      ["gap", "unknown"],
      ["viewability", "unknown"],
    ]);
  });
});

describe("what a caller has to send", () => {
  it("leaves open whose report holds a named party's count, and never guesses", () => {
    const [line] = lines((d) => delete (d.agreed as Loose).deciding_count);
    expect(line.decides).toBeNull();
    expect(openPoints([line])).toEqual([
      {
        line: "pkg_001",
        point: "deciding_count",
        say: "The terms name campaignmanager.google.com as the counter. They do not say whether that count will be in the seller's report or the buyer's.",
      },
    ]);
  });

  it("lets the seller's count decide when the terms name nobody", () => {
    const [line] = lines((d) => {
      delete (d.order.packages[0] as Loose).measurement_terms;
      delete (d.delivery.media_buy_deliveries[0].by_package[0] as Loose).measurement_window;
      delete (d as Loose).usage;
      delete (d as Loose).agreed;
      Object.assign(d.delivery.media_buy_deliveries[0].by_package[0], { rate: 10 });
    });
    expect(line).toMatchObject({
      decides: "seller",
      counter: null,
      rate: null,
      reportedRate: 10,
      tolerancePercent: null,
      window: null,
      deadlineHours: null,
      remedies: [],
      counts: { buyer: null },
    });
  });

  it("reads a price by the result, and refuses one it cannot count", () => {
    const byResult = (d: typeof example) => {
      d.agreed.prices[0] = { package_id: "pkg_001", pricing_model: "cpa", rate: 8 };
      Object.assign(d.order.packages[0], { impressions: 9, budget: 500 });
      Object.assign(d.usage.usage[0], { conversions: 11 });
      Object.assign(d.delivery.media_buy_deliveries[0].by_package[0], {
        pricing_model: "cpa",
        conversions: 12,
      });
    };
    expect(lines(byResult)[0]).toMatchObject({
      unit: "conversions",
      per: 1,
      rate: 8,
      budget: 500,
      promised: null,
      counts: { seller: { units: 12 }, buyer: { units: 11 } },
    });
    expect(lines((d) => Object.assign(d.order.packages[0], { impressions: 9 }))[0].promised).toBe(
      9,
    );
    expect(problem((d) => (d.agreed.prices[0].pricing_model = "flat_rate"))).toContain(
      `pkg_001 is priced by "flat_rate". Only cpm and cpa can be compared`,
    );
  });

  it("does not compare a report priced another way than the terms", () => {
    const reported = (model: string) => (d: typeof example) =>
      Object.assign(d.delivery.media_buy_deliveries[0].by_package[0], { pricing_model: model });
    expect(problem(reported("cpa"))).toContain(
      `prices pkg_001 by "cpa", and the terms were read as a price by the thousand impressions.`,
    );
    expect(
      problem((d) => {
        d.agreed.prices[0].pricing_model = "cpa";
        reported("cpc")(d);
      }),
    ).toContain(`by "cpc", and the terms were read as a price by the conversion.`);
  });

  it("refuses a delivery report or a currency that belongs to another order", () => {
    expect(problem((d) => (d.order.media_buy_id = "mb_other"))).toBe(
      "The delivery report has no row for the order mb_other.",
    );
    expect(problem((d) => (d.usage.usage[0].currency = "EUR"))).toBe(
      "The usage report and the order are in different currencies.",
    );
  });

  it("drops what it does not use and refuses what it cannot read", () => {
    const { order, delivery, usage } = example;
    expect(adcpReports.parse({ delivery, usage }).usage!.usage[0]).not.toHaveProperty("account");
    const reads = (record: Loose) =>
      adcpReports.safeParse({
        delivery,
        usage: { ...usage, usage: [{ ...usage.usage[0], ...record }] },
      }).success;
    expect(reads({})).toBe(true);
    expect(reads({ impressions: -1 })).toBe(false);
    expect(reads({ impressions: 1.5 })).toBe(false);
    expect(reads({ currency: "dollars" })).toBe(false);
    expect(adcpOrder.safeParse({ order }).success).toBe(true);
    expect(adcpOrder.safeParse({ order, agreed: { price: 10 } }).success).toBe(false);
  });
});

describe("which count is whose", () => {
  const second = { package_id: "pkg_002", pricing_option_id: "po_2", measurement_terms: terms };
  const two = (record: Loose) => (d: typeof example) => {
    d.order.packages.push(second);
    d.agreed.prices.push({ package_id: "pkg_002", pricing_model: "cpm", rate: 20 });
    Object.assign(d.usage.usage[0], record);
  };

  it("places a usage record by its package or by its price, and asks when neither says", () => {
    const units = (record: Loose) =>
      lines(two(record)).map((line) => line.counts.buyer?.units ?? null);
    expect(units({ package_id: "pkg_002" })).toEqual([null, 5_040_000]);
    expect(units({ pricing_option_id: "po_2" })).toEqual([null, 5_040_000]);
    expect(problem(two({}))).toContain("Add package_id to each usage record.");
    expect(problem(two({ package_id: "pkg_009" }))).toContain("Add package_id");
  });

  it("has no seller's count for a package the delivery report leaves out", () => {
    expect(lines(two({ package_id: "pkg_002" }))[1].counts.seller).toBeNull();
    const unmeasured = lines(
      (d) => delete (d.delivery.media_buy_deliveries[0].by_package[0] as Loose).impressions,
    );
    expect(unmeasured[0].counts.seller).toBeNull();
  });

  it("reads finality from the order's row when the package does not say, and never assumes it", () => {
    const seller = (change: (row: Loose, pack: Loose) => void) =>
      lines((d) => {
        const row = d.delivery.media_buy_deliveries[0];
        const pack = row.by_package[0] as Loose;
        delete pack.is_final;
        delete pack.finalized_at;
        change(row as Loose, pack);
      })[0].counts.seller;
    expect(seller(() => {})).toMatchObject({ final: true, finalizedAt: "2026-04-08T18:00:00Z" });
    expect(
      seller((row) => {
        delete row.is_final;
        delete row.finalized_at;
      }),
    ).toMatchObject({ final: false, finalizedAt: null });
  });

  it("takes the buyer's last word: final over early, then the later final", () => {
    const after = (...extra: Loose[]) =>
      lines((d) => {
        const base = d.usage.usage[0];
        d.usage.usage = extra.map((more) => ({ ...base, ...more }));
      })[0].counts.buyer;
    const early = { impressions: 1, final: false, finalized_at: undefined };
    const first = { impressions: 2 };
    const corrected = { impressions: 3, finalized_at: "2026-04-10T00:00:00Z" };
    expect(after(early, first)?.units).toBe(2);
    expect(after(first, early)?.units).toBe(2);
    expect(after({ ...early, impressions: 9 }, early)?.units).toBe(1);
    expect(after(corrected, first)?.units).toBe(3);
    expect(after(first, corrected)?.units).toBe(3);
    expect(after({ ...early, final: undefined, measurement_window: undefined })).toMatchObject({
      final: false,
      finalizedAt: null,
      window: null,
    });
  });

  it("uses a quality figure only from the measurer the terms name", () => {
    const seen = (viewability: Loose | undefined, metric = "viewability") =>
      lines((d) => {
        Object.assign(d.order.packages[0], {
          performance_standards: [
            { metric, threshold: 0.7, vendor: { domain: "measurer.example" } },
          ],
        });
        Object.assign(d.delivery.media_buy_deliveries[0].by_package[0], { viewability });
      })[0];
    const named = { vendor: { domain: "measurer.example" }, viewable_rate: 0.66 };
    expect(seen(named)).toMatchObject({
      measured: { viewability: 0.66 },
      standards: [{ ceiling: false, countedBy: "measurer.example" }],
    });
    expect(seen({ ...named, viewable_rate: undefined }).measured).toEqual({});
    expect(seen({ viewable_rate: 0.66 }).measured).toEqual({});
    expect(seen(undefined).measured).toEqual({});
    expect(seen(named, "ivt")).toMatchObject({ measured: {}, standards: [{ ceiling: true }] });
  });
});
