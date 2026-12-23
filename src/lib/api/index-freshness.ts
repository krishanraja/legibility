import { z } from "zod";
import cohortData from "@/data/cohorts.json";
import { HOMEPAGE_REASONS } from "./readability";

const cohorts = new Set(cohortData.cohorts.map((c) => c.id));
const targets = new Set(
  cohortData.cohorts.flatMap((c) => c.sites.map((s) => JSON.stringify([c.id, s.domain, s.target]))),
);
// One weekly cycle plus a day for a delayed runner or a supervised retry.
export const MAX_SWEEP_AGE = 8 * 24 * 60 * 60 * 1000;
export const MAX_INCONCLUSIVE_RATE = 0.25;
export type SweepState = "current" | "empty" | "stale" | "unavailable";

// Postgres timestamps include up to six fractional digits. Date.parse
// alone would treat a one-microsecond overlap as equality.
const instant = z.iso
  .datetime({ offset: true })
  .refine((value) => !/\.\d{7}/.test(value))
  .transform((value) => {
    const fraction = value.match(/\.(\d+)/)?.[1] ?? "";
    return Date.parse(value) * 1000 + Number(fraction.padEnd(6, "0").slice(3));
  })
  .pipe(z.int());
const priorRun = z.object({
  id: z.string().min(1),
  started_at: instant,
  finished_at: instant.nullable(),
  status: z.enum(["ok", "failed", "running", "capped"]),
});
// Match the hard time limit in .github/workflows/sweep.yml.
const WRITER_LIMIT_US = 20 * 60 * 1_000_000;
const snapshot = z.object({
  run: z.object({
    id: z.string().min(1),
    started_at: instant,
    finished_at: instant,
    status: z.literal("ok"),
    cohorts: z.array(z.string()).length(cohorts.size),
    attempted: z.literal(targets.size),
    succeeded: z.int().nonnegative(),
    failed: z.int().nonnegative(),
    blocked: z.int().nonnegative(),
    inserted: z.int().nonnegative(),
  }),
  rows: z
    .array(
      z.object({
        domain: z.string(),
        target: z.string(),
        cohort: z.string(),
        observed_at: instant,
        readable: z.boolean(),
        method: z.enum(["jsonld", "opengraph", "none"]),
        robots_allowed: z.boolean(),
        failure_reason: z.enum(HOMEPAGE_REASONS).nullable(),
      }),
    )
    .length(targets.size),
});

/** The writer stamps changed rows with the start of the run. An unchanged
 * site's original observation can be old. Verify the run against every row
 * and its totals before applying the age limit to its completion time. */
export function sweepState(
  run: unknown,
  rows: unknown[],
  now: number,
  previous?: unknown,
): SweepState {
  if (run === undefined && !rows.length) return "empty";
  const parsed = snapshot.safeParse({ run, rows });
  if (!parsed.success || !Number.isFinite(now)) return "unavailable";
  const summary = parsed.data.run;
  const { started_at: start, finished_at: end } = summary;
  if (end < start || end > now * 1000 || end - start > WRITER_LIMIT_US) return "unavailable";

  if (previous !== undefined) {
    const prior = priorRun.safeParse(previous);
    if (!prior.success) return "unavailable";
    const { id, started_at: began, finished_at: done, status } = prior.data;
    if (id === summary.id || began >= start) return "unavailable";
    // A stalled predecessor can still write into domain_latest. Count from
    // the new run's start, so waiting alone cannot validate mixed data.
    if (status === "running") {
      if (done !== null || start - began < WRITER_LIMIT_US) return "unavailable";
    } else if (done === null || done < began || done > start) {
      return "unavailable";
    }
  }

  const names = new Set(cohorts);
  if (summary.cohorts.some((id) => !names.delete(id))) return "unavailable";
  const remaining = new Set(targets);
  let succeeded = 0,
    inserted = 0,
    blocked = 0,
    inconclusive = 0;
  for (const row of parsed.data.rows) {
    const observed = row.observed_at;
    const reason = row.failure_reason;
    if (
      !remaining.delete(JSON.stringify([row.cohort, row.domain, row.target])) ||
      observed > start ||
      row.readable !== (reason === null) ||
      row.readable !== (row.method !== "none") ||
      row.robots_allowed !== (reason !== "robots_disallowed")
    )
      return "unavailable";
    if (row.readable) succeeded++;
    if (observed === start) inserted++;
    if (reason === "blocked") blocked++;
    if (reason === "error" || reason === "timeout") inconclusive++;
  }
  if (
    succeeded !== summary.succeeded ||
    summary.attempted - succeeded !== summary.failed ||
    blocked !== summary.blocked ||
    inserted !== summary.inserted ||
    inconclusive / summary.attempted > MAX_INCONCLUSIVE_RATE
  )
    return "unavailable";
  return now * 1000 - end > MAX_SWEEP_AGE * 1000 ? "stale" : "current";
}
