import { trialMeasurement } from "./trial-report";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  TRIAL_DEFAULTS,
  TRIAL_USED_UP_MESSAGE,
  autoTrialEnabled,
  grantErrorMessage,
  parseGrantForm,
  trialFuseCents,
} from "./trial";

const ROOT = resolve(__dirname, "../../..");

describe("trial cost input", () => {
  it("permits a measured zero and guards size, precision and consistency", () => {
    const empty = { calls: 0, avg_usd: null, p95_usd: null, max_usd: null };
    const full = { calls: 2, avg_usd: 0.1, p95_usd: 0.19, max_usd: 0.2 };
    for (const r of [empty, full, { calls: 1, avg_usd: 0, p95_usd: 0, max_usd: 0 }])
      expect(trialMeasurement.parse(r)).toEqual(r);
    for (const r of [
      null,
      [],
      {},
      { ...empty, avg_usd: 0 },
      { ...empty, p95_usd: 0 },
      { ...empty, max_usd: 0 },
      { ...full, calls: -1 },
      { ...full, avg_usd: null },
      { ...full, p95_usd: null },
      { ...full, max_usd: null },
      { ...full, avg_usd: 0.0000007 },
      { ...full, p95_usd: 0.23 },
      { ...full, avg_usd: 0.3 },
      { ...full, max_usd: 10000 },
    ])
      expect(trialMeasurement.safeParse(r).success).toBe(false);
  });
});

describe("trialFuseCents", () => {
  it("6. sizes the fuse from the allowance and the measured cost, so it never stops a trial early", () => {
    // 5,000 reads at a measured 1.2 cents a call: the trial's own fuse covers three times that.
    expect(trialFuseCents(5000, { calls: 100, avg_usd: 0.004, p95_usd: 0.012 })).toBe(18000);
    expect(trialFuseCents(5000, { calls: 100, avg_usd: 0.004, p95_usd: 0.012 })).toBeGreaterThan(
      5000 * 0.012 * 100,
    );
  });

  it("rounds once at the cent boundary for the database's six-decimal observations", () => {
    for (const [allowance, micros, expected] of [
      [5000, 2470000, 3705000],
      [53, 330000, 5247],
      [53, 330001, 5248],
      [53, 329999, 5247],
      [1000000, 1000001, 300000300],
      [5000, 12001, 18002],
      [5000, 11999, 17999],
    ])
      expect(trialFuseCents(allowance, { calls: 1, avg_usd: 0, p95_usd: micros / 1_000_000 })).toBe(
        expected,
      );
  });
  it("uses the Free plan's notional cost with no measurement, and never goes below Free's fuse", () => {
    expect(trialFuseCents(5000, null)).toBe(30000);
    expect(trialFuseCents(5000, { calls: 0, avg_usd: null, p95_usd: null })).toBe(30000);
    expect(trialFuseCents(5000, { calls: 5, avg_usd: null, p95_usd: 0.01 })).toBe(15000);
    expect(trialFuseCents(10, { calls: 5, avg_usd: 0.001, p95_usd: null })).toBe(
      TRIAL_DEFAULTS.minFuseCents,
    );
  });
});

describe("parseGrantForm", () => {
  it("defaults to the recommended trial", () => {
    expect(parseGrantForm({})).toEqual({
      ok: true,
      form: { allowance: 5000, days: 30, invitationId: null, costFuseCents: null },
    });
    expect(
      parseGrantForm({
        allowance: 2000,
        days: 14,
        invitationId: " legibility:x ",
        costFuseCents: "900",
      }),
    ).toEqual({
      ok: true,
      form: { allowance: 2000, days: 14, invitationId: "legibility:x", costFuseCents: 900 },
    });
  });

  it("4. refuses more than 30 days, and anything else malformed", () => {
    expect(parseGrantForm({ days: 31 }).ok).toBe(false);
    expect(parseGrantForm({ days: 0 }).ok).toBe(false);
    expect(parseGrantForm({ allowance: 0 }).ok).toBe(false);
    expect(parseGrantForm({ allowance: 1.5 }).ok).toBe(false);
    expect(parseGrantForm({ invitationId: "not one" }).ok).toBe(false);
    for (const value of [-1, 0, NaN, Infinity, 0.001, 2.343, 1e10]) {
      expect(parseGrantForm({ costFuseCents: value }).ok).toBe(false);
    }
    for (const value of [0.01, 0.29, 9999999999.99])
      expect(parseGrantForm({ costFuseCents: value }).ok).toBe(true);
    expect(parseGrantForm({ costFuseCents: null }).ok).toBe(true);
    expect(parseGrantForm({ costFuseCents: "" }).ok).toBe(true);
  });
});

describe("words and switches", () => {
  it("2. the 402 says the trial is used up and that nothing was charged", () => {
    expect(TRIAL_USED_UP_MESSAGE).toContain("trial is used up");
    expect(TRIAL_USED_UP_MESSAGE).toContain("Nothing was charged");
  });

  it("names each refusal from the database", () => {
    expect(grantErrorMessage({ message: "trial_already_granted" })).toContain("already had");
    expect(grantErrorMessage({ message: "trial_too_long" })).toContain("1 to 30 days");
    expect(grantErrorMessage({ message: "invalid_invitation_id" })).toContain("invitation");
    expect(grantErrorMessage({ message: "other" })).toBe("That did not save.");
    expect(grantErrorMessage(null, "Check before retrying.")).toBe("Check before retrying.");
    expect(grantErrorMessage(null)).toBe("That did not save.");
  });

  it("automatic trials are off unless switched on", () => {
    expect(autoTrialEnabled({})).toBe(false);
    expect(autoTrialEnabled({ FOUNDING_AUTO_TRIAL: "1" })).toBe(false);
    expect(autoTrialEnabled({ FOUNDING_AUTO_TRIAL: "true" })).toBe(true);
  });

  it("7. the trial code never calls Stripe", () => {
    for (const f of [
      "src/lib/api/trial.ts",
      "src/lib/api/trials.functions.ts",
      "src/components/admin/Trials.tsx",
      "supabase/migrations/20261027170000_trial_grants.sql",
    ]) {
      const text = readFileSync(resolve(ROOT, f), "utf8");
      expect(text, f).not.toMatch(/api\.stripe\.com|stripePost|STRIPE_SECRET_KEY/);
    }
  });
});
