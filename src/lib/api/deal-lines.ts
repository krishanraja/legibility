// A deal in no trade's rulebook, written out line by line.
//
// Anything bought by the unit fits: support tickets an AI resolved, calls to a paid service, sales
// an agent sent. deal-adcp.ts reads one trade's own messages; this reads the plain form.
import { z } from "zod";
import type { Facts, Terms } from "./deal-match";

export const instant = z.iso.datetime({ offset: true });
export const amount = z.number().min(0).max(1e12);
export const units = z.int().min(0).max(1e13);
export const name = z.string().min(1).max(200);
export const currency = z.string().regex(/^[A-Z]{3}$/);
const side = z.enum(["seller", "buyer"]);
const share = z.number().min(0).max(1);
const once = <T>(items: T[], key: (item: T) => string) =>
  new Set(items.map(key)).size === items.length;

const agreedLine = z.strictObject({
  line: name,
  unit: name,
  per: z.int().min(1).max(1e9).default(1),
  rate: amount.optional(),
  currency,
  budget: amount.optional(),
  promised: units.optional(),
  decides: side.optional(),
  counter: name.optional(),
  tolerance_percent: z.number().min(0).lt(100).optional(),
  window: name.optional(),
  window_closes_at: instant.optional(),
  deadline_hours: z.int().min(0).max(100_000).optional(),
  remedies: z.array(name).max(10).default([]),
  standards: z
    .array(
      z.strictObject({
        metric: name,
        threshold: share,
        at_most: z.boolean().default(false),
        counted_by: name,
      }),
    )
    .max(20)
    .default([]),
});
export const plainTerms = z
  .array(agreedLine)
  .min(1)
  .max(100)
  .refine((lines) => once(lines, ({ line }) => line), "Name each line once.")
  .refine(
    (lines) => lines.every((line) => line.currency === lines[0].currency),
    "Use one currency in each deal.",
  );

const report = z.strictObject({
  units,
  final: z.boolean().default(false),
  finalized_at: instant.optional(),
  window: name.optional(),
  /** Only when this count covers other days than the ones being billed. */
  start: instant.optional(),
  end: instant.optional(),
});
export const plainReports = z.strictObject({
  period: z.strictObject({ start: instant, end: instant }),
  lines: z
    .array(
      z.strictObject({
        line: name,
        seller: report.optional(),
        buyer: report.optional(),
        reported_rate: amount.optional(),
        measured: z.record(name, share).default({}),
        billed: amount.optional(),
      }),
    )
    .min(1)
    .max(100)
    .refine((lines) => once(lines, ({ line }) => line), "Report each line once."),
});

export const termsOf = (lines: z.infer<typeof plainTerms>): Terms[] =>
  lines.map((line) => ({
    line: line.line,
    unit: line.unit,
    rate: line.rate ?? null,
    per: line.per,
    currency: line.currency,
    budget: line.budget ?? null,
    promised: line.promised ?? null,
    decides: line.decides ?? null,
    counter: line.counter ?? null,
    tolerancePercent: line.tolerance_percent ?? null,
    window: line.window ?? null,
    windowClosesAt: line.window_closes_at ?? null,
    deadlineHours: line.deadline_hours ?? null,
    remedies: line.remedies,
    standards: line.standards.map(({ metric, threshold, at_most, counted_by }) => ({
      metric,
      threshold,
      ceiling: at_most,
      countedBy: counted_by,
    })),
  }));

/** What was reported for each agreed line. A line nobody reported has no counts. */
export function factsOf(terms: Terms[], { period, lines }: z.infer<typeof plainReports>): Facts[] {
  const count = (from: z.infer<typeof report> | undefined) =>
    from
      ? {
          units: from.units,
          final: from.final,
          finalizedAt: from.finalized_at ?? null,
          window: from.window ?? null,
          start: from.start ?? period.start,
          end: from.end ?? period.end,
        }
      : null;
  return terms.map((term) => {
    const reported = lines.find(({ line }) => line === term.line);
    return {
      counts: { seller: count(reported?.seller), buyer: count(reported?.buyer) },
      reportedRate: reported?.reported_rate ?? null,
      periodEnd: period.end,
      measured: reported?.measured ?? {},
      billed: reported?.billed ?? null,
    };
  });
}
