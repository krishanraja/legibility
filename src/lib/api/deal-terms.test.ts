import { expect, it } from "vitest";
import type { Terms } from "./deal-match";
import { openPoints } from "./deal-terms";

const settled: Terms = {
  line: "one",
  unit: "impressions",
  rate: 10,
  per: 1000,
  currency: "USD",
  budget: null,
  promised: null,
  decides: "buyer",
  counter: "counter.example",
  tolerancePercent: 10,
  window: "c7",
  windowClosesAt: "2026-04-07T00:00:00Z",
  deadlineHours: 240,
  remedies: ["credit"],
  standards: [],
};
const open = (more: Partial<Terms>) => openPoints([{ ...settled, ...more }]).map((p) => p.point);

it("finds nothing open in terms that answer every question", () => {
  expect(open({})).toEqual([]);
});

it("names each question the terms leave for after the deal", () => {
  expect(
    open({
      rate: null,
      decides: null,
      tolerancePercent: null,
      windowClosesAt: null,
      deadlineHours: null,
      remedies: [],
    }),
  ).toEqual(["price", "deciding_count", "tolerance", "window_close", "deadline", "remedies"]);
});

it("says once that only the seller counts, and not that a counter is missing its rules", () => {
  const alone = { decides: "seller", counter: null, tolerancePercent: null } as const;
  expect(open({ ...alone, window: null, windowClosesAt: null, deadlineHours: null })).toEqual([
    "only_the_seller",
  ]);
});

it("answers line by line, in plain words", () => {
  const points = openPoints([settled, { ...settled, line: "two", windowClosesAt: null }]);
  expect(points).toEqual([
    {
      line: "two",
      point: "window_close",
      say: `The count settles for "c7", and the terms do not say when that ends.`,
    },
  ]);
});
