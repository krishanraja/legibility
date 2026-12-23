import { z } from "zod";
import archive from "../../data/archived-evaluation.json";
import { weekStamp } from "./internal-accounts";

const count = z.int().nonnegative();
const share = z.number().min(0).max(1);
const totalsRow = z.strictObject({
  week_start: z.iso.date(),
  iso_week: z.string(),
  external_keys: count,
  trusted_reads: count,
  billable_reads: count,
  active_accounts: count,
});

// A dated singleton is required even for zero. Reject partial pages, wrong
// weeks and impossible totals instead of coercing an absent number to zero.
export function readTotals(rows: unknown, now: Date) {
  const parsed = z.tuple([totalsRow]).safeParse(rows);
  if (!parsed.success) return null;
  const r = parsed.data[0];
  const { start, isoWeek } = weekStamp(now);
  if (
    r.week_start !== start ||
    r.iso_week !== isoWeek ||
    r.trusted_reads < r.external_keys ||
    (r.external_keys === 0 && r.trusted_reads !== 0) ||
    (r.active_accounts === 0 && (r.billable_reads > 0 || r.external_keys > 0))
  )
    return null;
  return {
    isoWeek,
    keys: r.external_keys,
    trustedReads: r.trusted_reads,
    billable: r.billable_reads,
    accounts: r.active_accounts,
  };
}

export const methodReport = z
  .array(
    z
      .strictObject({
        method: z.string().trim().min(1),
        calls: count.positive(),
        gate_pass: count,
        gate_pass_rate: share,
      })
      .refine(
        (r) =>
          r.gate_pass <= r.calls &&
          Math.abs(r.gate_pass / r.calls - r.gate_pass_rate) <= 0.00005001,
      ),
  )
  .refine((rows) => new Set(rows.map((r) => r.method)).size === rows.length);

// This row was reconstructed from the public artifact. It is historical
// evidence of a reported result, not an independent measurement or rerun.
export const RESTORED_RUN = archive.id;
export const EVALUATION_FIELDS =
  "id,created_at,calibration_version,split,n,precision_at_gate,precision_wilson_low,recall_gtin,adversarial_rejection,ece";

export const evaluation = z
  .strictObject({
    id: z.uuid(),
    created_at: z.iso.datetime({ offset: true }),
    calibration_version: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,99}$/),
    split: z.literal("test"),
    n: count.positive(),
    precision_at_gate: share,
    precision_wilson_low: share,
    recall_gtin: share,
    adversarial_rejection: share,
    ece: share,
  })
  .refine((r) => r.precision_wilson_low <= r.precision_at_gate)
  .refine(
    (r) =>
      r.id !== RESTORED_RUN ||
      (Date.parse(r.created_at) === Date.parse(archive.recorded_at) &&
        Object.entries(archive.reported).every(
          ([field, value]) => r[field as keyof typeof archive.reported] === value,
        )),
  );

const signal = z
  .strictObject({
    signal: z.enum([
      "live_trust_rate",
      "active_accounts_28d",
      "outcome_reports_30d",
      "hard_domain_share",
    ]),
    value: z.number().nonnegative().nullable(),
    red_threshold: z.string().min(1),
    status: z.enum(["no-data", "watch", "info", "ok", "RED"]),
  })
  .refine((r) =>
    r.signal === "live_trust_rate" || r.signal === "hard_domain_share"
      ? r.value === null || r.value <= 1
      : Number.isSafeInteger(r.value),
  );
export const monthlyReport = z
  .array(signal)
  .length(4)
  .refine((rows) => new Set(rows.map((r) => r.signal)).size === 4);
