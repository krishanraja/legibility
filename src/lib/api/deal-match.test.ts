import { describe, expect, it } from "vitest";
import { matchLine, type Count, type Facts, type LineAnswer, type Terms } from "./deal-match";

const AT = new Date("2026-05-01T00:00:00Z");
const count = (units: number, more: Partial<Count> = {}): Count => ({
  units,
  final: true,
  finalizedAt: "2026-04-08T18:00:00Z",
  window: "post_sivt",
  start: "2026-03-01T00:00:00Z",
  end: "2026-03-31T23:59:59Z",
  ...more,
});

type Deal = Terms & Facts & { decides: "seller" | "buyer" };
/** The example in AdCP 3.3.7, "Billing Authority": 5,120,000 against 5,040,000, 10% allowed. */
const deal = (more: Partial<Deal> = {}): Deal => ({
  line: "pkg_001",
  unit: "impressions",
  currency: "USD",
  rate: 10,
  per: 1000,
  budget: null,
  promised: null,
  decides: "buyer",
  counter: "campaignmanager.google.com",
  tolerancePercent: 10,
  window: "post_sivt",
  windowClosesAt: "2026-04-03T00:00:00Z",
  deadlineHours: 240,
  remedies: ["additional_delivery", "credit", "invoice_adjustment"],
  standards: [],
  counts: { seller: count(5_120_000), buyer: count(5_040_000) },
  reportedRate: null,
  periodEnd: "2026-03-31T23:59:59Z",
  measured: {},
  billed: null,
  ...more,
});
const match = (more: Partial<Deal> = {}, at = AT): LineAnswer => {
  const both = deal(more);
  return matchLine(both, both, at);
};
const says = (answer: LineAnswer, check: string) =>
  answer.findings.find((finding) => finding.check === check);

describe("two final counts", () => {
  it("gives the rulebook's own answer to the rulebook's own example", () => {
    const answer = match();
    expect(answer).toMatchObject({
      verdict: "matches",
      counted_by: "buyer",
      gap_percent: "1.56",
      allowed_percent: "10",
      payable_now: "50400.00",
      in_dispute: "0.00",
      over_billed: null,
      remedies: [],
    });
    expect(says(answer, "gap")?.say).toBe("The counts are 1.56% apart. The terms allow 10%.");
  });

  it("splits the money when the counts are too far apart, and names the agreed remedies", () => {
    const answer = match({
      rate: 15,
      window: null,
      budget: 60_000,
      counts: {
        seller: count(4_000_000, { window: null }),
        buyer: count(3_400_000, { window: null }),
      },
      billed: 60_000,
    });
    expect(answer).toMatchObject({
      verdict: "does_not_match",
      gap_percent: "15.00",
      payable_now: "51000.00",
      in_dispute: "9000.00",
      billed: "60000.00",
      over_billed: null,
      remedies: ["additional_delivery", "credit", "invoice_adjustment"],
    });
    expect(says(answer, "gap")).toEqual({
      check: "gap",
      result: "breach",
      say: "The counts are 15.00% apart: 4,000,000 and 3,400,000. The terms allow 10%.",
    });
  });

  it("treats a gap of exactly the tolerance as allowed", () => {
    const counts = { seller: count(1_000), buyer: count(900) };
    expect(match({ counts })).toMatchObject({
      verdict: "matches",
      gap_percent: "10.00",
    });
  });

  it("shows enough places to say which side of the limit a gap falls", () => {
    const counts = { seller: count(1_000_000), buyer: count(899_999) };
    expect(match({ counts })).toMatchObject({
      verdict: "does_not_match",
      gap_percent: "10.0001",
    });
  });

  it("agrees when both sides counted nothing", () => {
    const answer = match({ counts: { seller: count(0), buyer: count(0) } });
    expect(answer).toMatchObject({ verdict: "matches", gap_percent: "0.00", payable_now: "0.00" });
    expect(says(answer, "gap")?.say).toBe("The two counts are the same.");
  });

  it("cannot judge a gap when no tolerance was agreed", () => {
    const answer = match({ tolerancePercent: null });
    expect(answer).toMatchObject({
      verdict: "cannot_tell",
      allowed_percent: null,
      payable_now: "50400.00",
    });
    const same = { seller: count(7), buyer: count(7) };
    expect(match({ tolerancePercent: null, counts: same }).verdict).toBe("matches");
  });

  it("does not compare counts of different days", () => {
    const counts = {
      seller: count(5_120_000),
      buyer: count(5_040_000, { end: "2026-03-31T00:00:00Z" }),
    };
    const answer = match({ counts, billed: 51_200 });
    expect(answer).toMatchObject({ verdict: "cannot_tell", counted_by: null, payable_now: null });
    expect(says(answer, "gap")?.say).toContain("2026-03-01 to 2026-03-30");
    expect(says(answer, "bill")).toBeUndefined();
  });
});

describe("a count that is missing, late or not final", () => {
  const provisional = count(5_040_000, { final: false, finalizedAt: null });

  it("waits for the deciding side until its deadline", () => {
    const counts = { seller: count(5_120_000), buyer: provisional };
    const answer = match({ counts }, new Date("2026-04-05T00:00:00Z"));
    expect(answer).toMatchObject({ verdict: "cannot_tell", counted_by: null, payable_now: null });
    expect(says(answer, "final_count")?.say).toBe(
      `The buyer's count decides the bill, and there is no final one settled for "post_sivt" yet. It is due by 2026-04-13T00:00:00.000Z.`,
    );
  });

  it("lets the other side's final count stand in after the deadline", () => {
    const answer = match({ counts: { seller: count(5_120_000), buyer: null } });
    expect(answer).toMatchObject({
      verdict: "does_not_match",
      counted_by: "seller",
      payable_now: "51200.00",
    });
    expect(says(answer, "final_count")?.result).toBe("breach");
  });

  it("keeps both counts open when the deciding one came after its deadline", () => {
    const counts = {
      seller: count(5_120_000),
      buyer: count(5_040_000, { finalizedAt: "2026-04-14T09:00:00Z" }),
    };
    expect(match({ counts })).toMatchObject({
      verdict: "does_not_match",
      gap_percent: "1.56",
      payable_now: "50400.00",
      in_dispute: "800.00",
    });
    const undated = { ...counts, buyer: count(5_040_000, { finalizedAt: null }) };
    expect(match({ counts: undated }).verdict).toBe("matches");
  });

  it("works the deadline out from the days when no settling time was agreed, and says if it can't", () => {
    const waiting = (more: Partial<Deal>) =>
      says(
        match({ counts: { seller: null, buyer: null }, ...more }, new Date("2026-04-01T00:00:00Z")),
        "final_count",
      )?.say;
    expect(waiting({ window: null })).toContain("It is due by 2026-04-10T23:59:59.000Z.");
    expect(waiting({ windowClosesAt: null })).not.toContain("due by");
  });

  it("never puts the other count in when no deadline was agreed", () => {
    const counts = { seller: count(5_120_000, { window: null }), buyer: null };
    const answer = match({ counts, deadlineHours: null, window: null });
    expect(answer).toMatchObject({ verdict: "cannot_tell", counted_by: null });
    expect(says(answer, "final_count")?.say).toBe(
      "The buyer's count decides the bill, and there is no final one yet.",
    );
  });

  it("does not use a count that settled for a different time", () => {
    const counts = { seller: count(5_120_000), buyer: count(5_040_000, { window: "live" }) };
    expect(match({ counts, deadlineHours: null }).counted_by).toBeNull();
  });

  it("says when nothing checks the deciding count", () => {
    const counts = { seller: count(5_120_000), buyer: null };
    const answer = match({ counts, decides: "seller" });
    expect(answer).toMatchObject({
      verdict: "cannot_tell",
      counted_by: "seller",
      payable_now: "51200.00",
    });
    expect(says(answer, "gap")?.say).toBe(
      "The buyer has sent no count, so nothing checks the seller's. By the terms it still decides the bill.",
    );
  });

  it("does not compare a final count with one that can still move", () => {
    const against = (more: Partial<Count>) =>
      match({ counts: { seller: count(5_120_000, more), buyer: count(5_040_000) } });
    const early = against({ final: false });
    expect(early).toMatchObject({ verdict: "cannot_tell", gap_percent: "1.56", payable_now: null });
    expect(says(early, "gap")?.say).toBe(
      `The counts are 1.56% apart so far. The seller has not sent a final count settled for "post_sivt", so nothing checks the buyer's yet.`,
    );
    expect(against({ window: "live" }).gap_percent).toBeNull();
    const unsettled = {
      seller: count(5, { final: false, window: null }),
      buyer: count(5, { window: null }),
    };
    expect(says(match({ window: null, counts: unsettled }), "gap")?.say).toBe(
      "The counts are 0.00% apart so far. The seller has not sent a final count, so nothing checks the buyer's yet.",
    );
  });
});

describe("the bill", () => {
  it("says how much a bill is above what the counts support", () => {
    const answer = match({ billed: 51_200 });
    expect(answer).toMatchObject({ verdict: "does_not_match", over_billed: "800.00" });
    expect(says(answer, "bill")?.say).toBe(
      "The bill is USD 51200.00. The counts and the price support USD 50400.00 at most, so it is USD 800.00 too high.",
    );
  });

  it("measures a bill against the higher count while the gap is in dispute", () => {
    const counts = { seller: count(1_000_000), buyer: count(862_000) };
    const bill = (billed: number) => match({ counts, rate: 25, billed });
    expect(bill(25_000)).toMatchObject({ in_dispute: "3450.00", over_billed: null });
    expect(bill(25_100)).toMatchObject({ in_dispute: "3450.00", over_billed: "100.00" });
  });

  it("never calls a rounding an error", () => {
    // 333 at 10.01 a thousand is 3.33333, billed as 3.33. A bill of 3.34 is a cent too high.
    const counts = { seller: count(333), buyer: count(333) };
    const bill = (billed: number) => match({ counts, rate: 10.01, billed });
    expect(bill(3.33).verdict).toBe("matches");
    expect(bill(3.34).over_billed).toBe("0.01");
  });

  it("says when the price is missing, only the seller's word, or not the one agreed", () => {
    const priced = (rate: number | null, reportedRate: number | null) =>
      match({ rate, reportedRate });
    expect(priced(null, null)).toMatchObject({
      verdict: "cannot_tell",
      gap_percent: "1.56",
      payable_now: null,
      in_dispute: null,
    });
    expect(priced(null, 10)).toMatchObject({ verdict: "cannot_tell", payable_now: "50400.00" });
    expect(priced(10, 10).verdict).toBe("matches");
    const changed = priced(10, 11);
    expect(changed).toMatchObject({ verdict: "does_not_match", payable_now: "50400.00" });
    expect(says(changed, "price")?.say).toBe(
      "The terms say USD 10 and the seller's report says USD 11.",
    );
  });

  it("stops at the agreed limit", () => {
    const answer = match({ budget: 50_000, billed: 50_400 });
    expect(answer).toMatchObject({ payable_now: "50000.00", over_billed: "400.00" });
  });

  it("writes each currency with its own places, and reads prices as they are written", () => {
    const counts = { seller: count(1_001), buyer: count(1_001) };
    const at = (currency: string, rate: number) =>
      match({ counts, currency, rate, per: 1 }).payable_now;
    expect(at("JPY", 0.5)).toBe("501");
    expect(at("KWD", 0.0005)).toBe("0.501");
    expect(at("USD", 1e-7)).toBe("0.00");
    expect(at("USD", 0.1)).toBe("100.10");
  });
});

describe("promises beyond the count", () => {
  it("compares the promised units with the count that decides", () => {
    expect(says(match({ promised: 5_040_000 }), "promised")?.result).toBe("ok");
    const short = match({ promised: 5_100_000 });
    expect(short.verdict).toBe("does_not_match");
    expect(says(short, "promised")?.say).toBe(
      "5,100,000 impressions were promised and 5,040,000 were counted.",
    );
  });

  it("holds a floor, a ceiling and an unmeasured standard apart", () => {
    const standard = (metric: string, threshold: number) => ({
      metric,
      threshold,
      ceiling: metric === "ivt",
      countedBy: "measurer.example",
    });
    const answer = match({
      standards: [
        standard("viewability", 0.7),
        standard("completion_rate", 0.75),
        standard("ivt", 0.05),
        standard("brand_safety", 0.99),
      ],
      measured: { viewability: 0.7, completion_rate: 0.7499, ivt: 0.051 },
    });
    expect(answer.findings.slice(-4).map(({ result }) => result)).toEqual([
      "ok",
      "breach",
      "breach",
      "unknown",
    ]);
    expect(says(answer, "ivt")?.say).toBe(
      "The terms ask for at most 5.00% ivt, counted by measurer.example. The report says 5.10%.",
    );
    expect(says(answer, "brand_safety")?.say).toContain("Nobody has reported it.");
  });

  it("does not answer about promised units while no count decides", () => {
    const answer = match({
      promised: 5,
      counts: { seller: null, buyer: null },
      deadlineHours: null,
    });
    expect(says(answer, "promised")).toBeUndefined();
  });
});

it("adds up on every random deal, whoever counts and however far apart they are", () => {
  let seed = 7;
  const next = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
  for (let i = 0; i < 5_000; i++) {
    const [seller, buyer] = [next(9_000_000), next(9_000_000)];
    const rate = next(9_999) / 100;
    const tolerance = next(30);
    const decides = next(2) ? "seller" : "buyer";
    const answer = match({
      rate,
      decides,
      tolerancePercent: tolerance,
      counts: { seller: count(seller), buyer: count(buyer) },
    });
    const high = Math.max(seller, buyer);
    const low = Math.min(seller, buyer);
    const apart = BigInt(high - low) * 100n > BigInt(tolerance) * BigInt(high);
    const cents = (units: number) =>
      (BigInt(units) * BigInt(Math.round(rate * 100)) * 2n + 1000n) / 2000n;
    const inCents = (text: string | null) => BigInt(text!.replace(".", ""));
    expect(answer.verdict).toBe(apart ? "does_not_match" : "matches");
    if (apart) {
      expect(inCents(answer.payable_now)).toBe(cents(low));
      expect(inCents(answer.payable_now) + inCents(answer.in_dispute)).toBe(cents(high));
    } else {
      expect(inCents(answer.payable_now)).toBe(cents(decides === "seller" ? seller : buyer));
      expect(answer.in_dispute).toBe("0.00");
    }
  }
});
