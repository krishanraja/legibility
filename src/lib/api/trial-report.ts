import { z } from "zod";

const amount = z.number().nonnegative();
const instant = z.iso.datetime({ offset: true });
const count = z.int().nonnegative();
const trial = z.strictObject({
  account_id: z.uuid(),
  label: z.string().max(320).nullable(),
  starts_at: instant,
  ends_at: instant,
  ended_at: instant.nullable(),
  allowance: z.int().positive(),
  used: count,
  cost_fuse_cents: amount.positive(),
  cost_cents: amount,
  invitation_id: z.string().max(120).nullable(),
  state: z.enum(["active", "ended", "scheduled", "expired", "paid", "allowance", "cost"]),
});

const usd = amount.max(9999.999999).refine((v) => Number(v.toFixed(6)) === v);

export const trialMeasurement = z
  .strictObject({
    calls: count,
    avg_usd: usd.nullable(),
    p95_usd: usd.nullable(),
    max_usd: usd.nullable(),
  })
  .refine(({ calls, avg_usd, p95_usd, max_usd }) => {
    if (calls === 0) return avg_usd === null && p95_usd === null && max_usd === null;
    return (
      avg_usd !== null &&
      p95_usd !== null &&
      max_usd !== null &&
      Math.max(avg_usd, p95_usd) <= max_usd
    );
  });

export const trialPage = z
  .strictObject({
    page: count,
    page_size: z.literal(25),
    count,
    as_of: instant,
    trials: z.array(trial).max(25),
    measurement: trialMeasurement,
  })
  .refine(({ page, page_size, count, trials }) => {
    const start = page * page_size;
    const ids = new Set(trials.map((t) => t.account_id));
    return (
      start < Math.max(1, count) &&
      trials.length === Math.min(count - start, page_size) &&
      ids.size === trials.length
    );
  });

export type TrialRow = z.infer<typeof trial>;
