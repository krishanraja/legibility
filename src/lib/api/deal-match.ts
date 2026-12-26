// What two sides' counts of the same work mean for the bill, by the terms they agreed.
//
// Nothing here is about one trade. A line is something bought by the unit at a price, whose count
// one named side keeps. The rules are the ones already written down for advertising agents (AdCP
// 3.3, "Billing Authority"); deal-adcp.ts turns that rulebook's messages into these lines.
//
// Every sum is exact: counts and prices are whole-number fractions, never floating point. An
// answer says "cannot tell" whenever a fact is missing. It never fills one in. It checks the
// counts against each other and the terms, and cannot know whether a count was true.

export type Side = "seller" | "buyer";

/** What one side reported for a line. */
export type Count = {
  units: number;
  /** Only `true` is final. A report that does not say is not final. */
  final: boolean;
  finalizedAt: string | null;
  /** How long the count was left to settle, such as "c7" or "post_sivt". */
  window: string | null;
  start: string;
  end: string;
};

/** What the two sides agreed for one line, before any of it was delivered. */
export type Terms = {
  line: string;
  unit: string;
  /** The price of `per` units. Null when the terms do not say it. */
  rate: number | null;
  per: number;
  currency: string;
  /** The most this line may cost, or null when no limit was agreed. */
  budget: number | null;
  /** How many units were promised, or null when none were. */
  promised: number | null;
  /** Whose report holds the count that decides the bill. Null when the terms leave it open. */
  decides: Side | null;
  /** The party the terms name as the counter, if they name one. */
  counter: string | null;
  /** How far apart the two counts may be before it is a dispute. */
  tolerancePercent: number | null;
  window: string | null;
  windowClosesAt: string | null;
  /** How long the deciding side has to call its count final, once the days or the window end. */
  deadlineHours: number | null;
  remedies: string[];
  /** Shares that had to be met, such as 70% of adverts viewable. */
  standards: {
    metric: string;
    threshold: number;
    /** True when the share must stay at or under the threshold, as with invalid traffic. */
    ceiling: boolean;
    countedBy: string;
  }[];
};

/** What was reported and billed for that line afterwards. */
export type Facts = {
  counts: Record<Side, Count | null>;
  /** The price the seller's own report uses. */
  reportedRate: number | null;
  /** The last instant of the days being billed. */
  periodEnd: string;
  /** Each standard's reported share, by its metric. */
  measured: Record<string, number>;
  billed: number | null;
};

type Finding = { check: string; result: "ok" | "breach" | "unknown"; say: string };

export type LineAnswer = {
  line: string;
  verdict: "matches" | "does_not_match" | "cannot_tell";
  /** Whose final count the money below follows. Null when nobody's can be used yet. */
  counted_by: Side | null;
  gap_percent: string | null;
  allowed_percent: string | null;
  /** What both counts support, and what lies between them. */
  payable_now: string | null;
  in_dispute: string | null;
  billed: string | null;
  over_billed: string | null;
  remedies: string[];
  findings: Finding[];
};

// ------------------------------------------------------------------------------ exact numbers

type Exact = { n: bigint; d: bigint };

/** A number exactly as it is written: 0.1 is one tenth. */
function exact(value: number): Exact {
  const [digits, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = digits.split(".");
  const n = BigInt(whole + fraction);
  const places = fraction.length - Number(exponent);
  return places > 0 ? { n, d: 10n ** BigInt(places) } : { n: n * 10n ** BigInt(-places), d: 1n };
}
const times = (a: Exact, b: Exact): Exact => ({ n: a.n * b.n, d: a.d * b.d });
const less = (a: Exact, b: Exact): Exact => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });
const above = (a: Exact, b: Exact) => a.n * b.d > b.n * a.d;

/** Written out with a fixed number of places. A half rounds up. */
function written({ n, d }: Exact, places: number): string {
  const digits = ((n * 10n ** BigInt(places) * 2n + d) / (2n * d)).toString();
  if (places === 0) return digits;
  const padded = digits.padStart(places + 1, "0");
  return `${padded.slice(0, -places)}.${padded.slice(-places)}`;
}

/** How many places a currency is written with: two for dollars, none for yen. */
const places = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits as number;

/** Two places, or as many more as it takes to show which side of the limit it falls. */
function percent(value: Exact, limit: number | null): string {
  let shown = 2;
  while (
    limit !== null &&
    above(value, exact(limit)) !== above(exact(Number(written(value, shown))), exact(limit))
  )
    shown += 1;
  return written(value, shown);
}

/** The difference as a percentage of the larger count, the rulebook's own measure. */
const apart = (a: number, b: number): Exact => ({
  n: BigInt(Math.abs(a - b)) * 100n,
  // Two counts of nothing agree.
  d: BigInt(Math.max(a, b) || 1),
});

const share = (value: number) => `${written(times(exact(value), exact(100)), 2)}%`;
const day = (instant: number) => new Date(instant).toISOString().slice(0, 10);
/** The first and last day a count covers. Its end is the instant it stops, not a day it includes. */
const covers = ({ start, end }: Count) =>
  `${day(Date.parse(start))} to ${day(Date.parse(end) - 1)}`;
const grouped = (units: number) => units.toLocaleString("en-GB");

// ------------------------------------------------------------------------------ one line

/** When the deciding side's final count was due. Null when the terms do not let it be worked out. */
function deadline(terms: Terms, periodEnd: string): string | null {
  const from = terms.window ? terms.windowClosesAt : periodEnd;
  return terms.deadlineHours === null || from === null
    ? null
    : new Date(Date.parse(from) + terms.deadlineHours * 3_600_000).toISOString();
}

export function matchLine(line: Terms & { decides: Side }, facts: Facts, at: Date): LineAnswer {
  const findings: Finding[] = [];
  const note = (check: string, result: Finding["result"], say: string) =>
    void findings.push({ check, result, say });

  const money = (value: Exact) => written(value, places(line.currency));
  const price = (value: Exact) => `${line.currency} ${money(value)}`;
  // An order that does not say its price leaves only the seller's word for it.
  const { counts, reportedRate, billed: bill } = facts;
  const rate = line.rate ?? reportedRate;
  if (rate === null)
    note("price", "unknown", "Neither the terms nor the seller's report says the price.");
  else if (line.rate === null)
    note(
      "price",
      "unknown",
      `The terms sent do not say the price. We used the seller's own, ${line.currency} ${rate}.`,
    );
  else if (reportedRate !== null && reportedRate !== rate)
    note(
      "price",
      "breach",
      `The terms say ${line.currency} ${rate} and the seller's report says ${line.currency} ${reportedRate}.`,
    );
  const counted = (count: Count) => `${grouped(count.units)} ${line.unit}`;
  const worth = (units: number, price: number) => {
    const sum = times(times(exact(units), exact(price)), { n: 1n, d: BigInt(line.per) });
    const limit = line.budget === null ? sum : exact(line.budget);
    // In whole units of the currency, so that parts add up and a rounding is never an error.
    return exact(Number(money(above(sum, limit) ? limit : sum)));
  };

  const dueBy = deadline(line, facts.periodEnd);
  const decider = line.decides;
  const second = decider === "seller" ? "buyer" : "seller";
  const usable = (side: Side) => {
    const count = counts[side];
    return count?.final && count.window === line.window ? count : null;
  };
  const deciding = usable(decider);
  const checking = usable(second);

  let by: Side | null = null;
  /** The fewest and the most units the bill can be for. */
  let due: [number, number] | null = null;
  let gap: string | null = null;

  if (!deciding) {
    // The other side's count stands in only once the deciding one is late.
    if (checking && dueBy !== null && at > new Date(dueBy)) {
      by = second;
      due = [checking.units, checking.units];
      note(
        "final_count",
        "breach",
        `The ${decider}'s final count was due by ${dueBy} and has not come. The terms let the ${second}'s final count stand in: ${counted(checking)}.`,
      );
    } else {
      const settled = line.window ? ` settled for "${line.window}"` : "";
      const when = dueBy ? ` It is due by ${dueBy}.` : "";
      note(
        "final_count",
        "unknown",
        `The ${decider}'s count decides the bill, and there is no final one${settled} yet.${when}`,
      );
    }
  } else {
    // A final count that came after its deadline may be set aside, so both counts stay open.
    const { finalizedAt } = deciding;
    const late = dueBy !== null && finalizedAt !== null && new Date(finalizedAt) > new Date(dueBy);
    note(
      "final_count",
      late ? "breach" : "ok",
      `The ${decider}'s count decides the bill, and it is final: ${counted(deciding)}.${late ? ` It came on ${finalizedAt}, after the ${dueBy} the terms set, so the ${second} may use its own.` : ""}`,
    );
    if (!counts[second]) {
      by = decider;
      due = [deciding.units, deciding.units];
      note(
        "gap",
        "unknown",
        `The ${second} has sent no count, so nothing checks the ${decider}'s. By the terms it still decides the bill.`,
      );
    } else if (!checking) {
      const early = counts[second];
      const alike = early.window === line.window && covers(early) === covers(deciding);
      if (alike) gap = percent(apart(early.units, deciding.units), line.tolerancePercent);
      note(
        "gap",
        "unknown",
        `${alike ? `The counts are ${gap}% apart so far. ` : ""}The ${second} has not sent a final count${line.window ? ` settled for "${line.window}"` : ""}, so nothing checks the ${decider}'s yet.`,
      );
    } else if (covers(deciding) !== covers(checking)) {
      note(
        "gap",
        "unknown",
        `The counts cover different days: the ${decider}'s ${covers(deciding)}, the ${second}'s ${covers(checking)}.`,
      );
    } else {
      by = decider;
      const [low, high] = [deciding.units, checking.units].sort((x, y) => x - y);
      const difference = apart(low, high);
      const allowed = line.tolerancePercent;
      gap = percent(difference, allowed);
      if (allowed !== null && above(difference, exact(allowed))) {
        due = [low, high];
        note(
          "gap",
          "breach",
          `The counts are ${gap}% apart: ${grouped(high)} and ${grouped(low)}. The terms allow ${allowed}%.`,
        );
      } else {
        due = late ? [low, high] : [deciding.units, deciding.units];
        if (allowed === null && high !== low)
          note(
            "gap",
            "unknown",
            `The counts are ${gap}% apart, and the terms do not say how far apart they may be.`,
          );
        else
          note(
            "gap",
            "ok",
            high === low
              ? "The two counts are the same."
              : `The counts are ${gap}% apart. The terms allow ${allowed}%.`,
          );
      }
    }
  }

  const least = due && rate !== null ? worth(due[0], rate) : null;
  const most = due && rate !== null ? worth(due[1], rate) : null;
  let over: string | null = null;
  if (bill !== null && most) {
    const billed = exact(bill);
    if (above(billed, most)) {
      over = money(less(billed, most));
      note(
        "bill",
        "breach",
        `The bill is ${price(billed)}. The counts and the price support ${price(most)} at most, so it is ${line.currency} ${over} too high.`,
      );
    } else {
      note("bill", "ok", `The bill of ${price(billed)} is no more than the counts support.`);
    }
  }

  const { promised } = line;
  if (by && promised !== null) {
    const { units } = counts[by]!;
    note(
      "promised",
      units < promised ? "breach" : "ok",
      `${grouped(promised)} ${line.unit} were promised and ${grouped(units)} were counted.`,
    );
  }

  for (const { metric, threshold, ceiling, countedBy } of line.standards) {
    const measured = facts.measured[metric];
    const wanted = `The terms ask for ${ceiling ? "at most" : "at least"} ${share(threshold)} ${metric}, counted by ${countedBy}.`;
    if (measured === undefined) note(metric, "unknown", `${wanted} Nobody has reported it.`);
    else {
      const [value, limit] = [exact(measured), exact(threshold)];
      const missed = ceiling ? above(value, limit) : above(limit, value);
      note(metric, missed ? "breach" : "ok", `${wanted} The report says ${share(measured)}.`);
    }
  }

  const billing = ["price", "final_count", "bill"];
  const short = findings.some((f) => f.result === "breach" && !billing.includes(f.check));
  const has = (result: Finding["result"]) => findings.some((f) => f.result === result);
  const verdict = has("breach") ? "does_not_match" : has("unknown") ? "cannot_tell" : "matches";
  return {
    line: line.line,
    verdict,
    counted_by: by,
    gap_percent: gap,
    allowed_percent: line.tolerancePercent === null ? null : String(line.tolerancePercent),
    payable_now: least && money(least),
    in_dispute: least && most && money(less(most, least)),
    billed: bill === null ? null : money(exact(bill)),
    over_billed: over,
    // The menu both sides agreed for work that fell short. A bill that is too high needs a lower
    // bill and no remedy. Which remedy applies is theirs to settle.
    remedies: short ? line.remedies : [],
    findings,
  };
}
