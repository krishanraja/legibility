// Exercise the same formatters as the CLI. No database or service configuration.
import { expect, it } from "bun:test";
import { calibration } from "./sync-calibration";
import { priceCards } from "./sync-plans";
import { RESTORED_RUN } from "../src/lib/api/metric-report";

const run = {
  id: "00000000-0000-4000-8000-000000000001",
  created_at: "2026-03-01T00:15:00+01:00",
  split: "test",
  n: 30,
  precision_at_gate: 0.8,
  precision_wilson_low: 0.5,
  ece: 0.17,
  recall_gtin: 0.6,
  adversarial_rejection: 0.9,
  calibration_version: "test-1",
};

it("preserves measured values and the UTC date of the stored record", () => {
  expect(calibration([run])).toMatchObject({
    restored: false,
    recorded_at: "2026-02-28",
    precision_at_gate: 0.8,
    precision_wilson_low: 0.5,
    n: 30,
    split: "test",
    calibration_version: "test-1",
  });
});

it("rejects an absent, ambiguous or unsuitable measurement", () => {
  expect(() => calibration([])).toThrow();
  expect(() => calibration([run, run])).toThrow();
  for (const invalid of [
    { split: "calibrate" },
    { created_at: "2025-02-29T00:00:00Z" },
    { created_at: "9999-01-01T00:00:00Z" },
    { n: -1 },
    { id: undefined },
    { precision_wilson_low: 0.95 },
    { ece: null },
    { recall_gtin: 1.01 },
    { adversarial_rejection: -0.2 },
    { calibration_version: "unknown\ninjection" },
    { id: RESTORED_RUN },
  ])
    expect(() => calibration([{ ...run, ...invalid }])).toThrow();
});

const plans = [
  {
    id: "free",
    name: "Free",
    active: true,
    sort_order: 0,
    price_cents: 0,
    included_calls: 20,
    rate_per_sec: 1,
    overage_cents_per_call: 2,
    tagline: "20 trusted reads per month, no card",
    features: ["20 trusted reads included", "No card, hard stop at the quota"],
  },
  {
    id: "starter",
    name: "Starter",
    active: true,
    sort_order: 1,
    price_cents: 1050,
    included_calls: 500,
    rate_per_sec: 10,
    overage_cents_per_call: 2,
    tagline: "500 trusted reads, $0.02 per read after",
    features: ["500 trusted reads included", "$0.02 per read after that"],
  },
  {
    id: "growth",
    name: "Growth",
    active: true,
    sort_order: 2,
    price_cents: 3000,
    included_calls: 10000,
    rate_per_sec: 50,
    overage_cents_per_call: 0.5,
    tagline: "10,000 trusted reads, $0.005 per read after",
    features: ["10,000 trusted reads included", "$0.005 per read after that"],
  },
];
it("retains half-cent rates, renders cents exactly and omits private identifiers", () => {
  const cards = priceCards(plans).plans;
  expect(cards.map((r) => r.price)).toEqual(["$0", "$10.50", "$30"]);
  expect(cards[2].tagline).toContain("$0.005 ");
  expect(Object.keys(cards[0])).toEqual(["id", "name", "price", "tagline", "features", "terms"]);
  expect(cards[2].terms).toEqual({ included: 10000, overageMicros: 5000, perMinute: 3000 });
});

it("rejects missing, malformed, duplicated or contradictory tiers", () => {
  expect(() => priceCards(plans.slice(0, 2))).toThrow();
  expect(() => priceCards([...plans, plans[2]])).toThrow();
  expect(() => priceCards([{ ...plans[0], price_cents: 50 }, ...plans.slice(1)])).toThrow();
  for (const invalid of [
    { active: false },
    { id: "free" },
    { price_cents: -1 },
    { price_cents: 0 },
    { name: "Growth" },
    { sort_order: 2 },
    { rate_per_sec: 11 },
    { included_calls: 501 },
    { overage_cents_per_call: 0 },
    { overage_cents_per_call: 0.1 },
    { tagline: "More" },
    { features: ["500 trusted reads included", "$99 per read after that"] },
    { features: ["1,000 trusted reads included", "$0.02 per read after that"] },
    { features: [{}, null] },
  ])
    expect(() => priceCards([plans[0], { ...plans[1], ...invalid }, plans[2]])).toThrow();
});
