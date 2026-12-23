import { expect, it } from "vitest";
import { extraUse, invoiceAmount, checkoutTerms, overagePrice, planRate } from "./billing-display";

it.each([
  [2900, "usd", "29.00 USD"],
  [19900, "gbp", "199.00 GBP"],
  [2900, "jpy", "2900 JPY"],
  [500, "isk", "5.00 ISK"],
  [500, "UGX", "5.00 UGX"],
])("formats Stripe invoice units %s %s", (n, code, text) =>
  expect(invoiceAmount(n, code)).toBe(text),
);
const plan = { id: "growth", included_calls: 50000, overage_cents_per_call: 0.5 };
const grant = { plan_id: "growth", included_calls: 50000, used_billable: 50001 };
it("quotes the allowance, fractional cents and actual minute budget together", () => {
  const growth = checkoutTerms({ ...plan, rate_per_sec: 50 });
  expect(growth).toEqual({ included: 50000, overageMicros: 5000, perMinute: 3000 });
  expect(overagePrice(growth.overageMicros)).toBe("$0.005");
  expect(overagePrice(100000)).toBe("$0.10");
  expect(
    checkoutTerms({ id: "free", included_calls: 1000, overage_cents_per_call: 2, rate_per_sec: 1 }),
  ).toEqual({
    included: 1000,
    overageMicros: 0,
    perMinute: 60,
  });
});
it.each([
  [1, "60 calls/min per account"],
  [10, "600 calls/min per account"],
  [50, "3,000 calls/min per account"],
  [5, "300 calls/min per account"],
])("shows the quoted per-account budget for a rate of %s", (rate_per_sec, label) => {
  expect(planRate(checkoutTerms({ ...plan, rate_per_sec }))).toBe(label);
});

it("only estimates paid reads above the allowance", () => {
  for (const id of ["trial", "free", "unknown"]) {
    expect(extraUse({ ...grant, plan_id: id }, plan)).toBeNull();
  }
  expect(extraUse({ ...grant, used_billable: 50000 }, plan)).toBeNull();
  expect(extraUse({ ...grant, used_billable: 0 }, plan)).toBeNull();
  expect(extraUse(grant, plan)).toEqual({ count: 1, estimate: "$0.005" });
  expect(extraUse({ ...grant, used_billable: 50003 }, plan)).toEqual({
    count: 3,
    estimate: "$0.015",
  });
  expect(
    extraUse(
      { ...grant, plan_id: "starter", included_calls: 5000, used_billable: 5001 },
      { id: "starter", included_calls: 5000, overage_cents_per_call: 1 },
    ),
  ).toEqual({ count: 1, estimate: "$0.01" });
});
it("keeps the count but withholds an estimate if the rate cannot be confirmed", () => {
  for (const row of [
    null,
    { ...plan, id: "starter" },
    { ...plan, included_calls: 42 },
    ...[NaN, 0, -1, 1e-8, 1e20].map((overage_cents_per_call) => ({
      ...plan,
      overage_cents_per_call,
    })),
  ]) {
    expect(extraUse(grant, row)).toEqual({ count: 1, estimate: null });
  }
});
