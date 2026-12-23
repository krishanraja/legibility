import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { MAX_SWEEP_AGE, sweepState, type SweepState } from "./index-freshness";
import { measuredRows } from "./internal-accounts";
import { aggregate, type CohortSummary } from "@/lib/api/cohort";

/**
 * The published machine-readability index.
 *
 * Public and unauthenticated: this is the number the product exists to publish. It reads
 * through the service role because `observations`, `sweep_runs` and the derived views are
 * service-role only by design, so the raw rows are never reachable from a browser and the
 * only way to see them is through the aggregate this returns.
 *
 * Called from the route loader so the figures are in the server-rendered HTML. A page that
 * argues sites should be machine readable cannot deliver its own central claim by JavaScript.
 *
 * The current state of the cohort is computed from `domain_latest`, which is the newest
 * observation per domain, and deliberately NOT from `cohort_readability`, which groups by
 * run. Those are different questions and the difference is not cosmetic. Observations
 * deduplicate on content, so a sweep that finds nothing changed inserts nothing and a sweep
 * that finds one page changed inserts one row. `cohort_readability` for the newest run then
 * describes only what moved, not what is true: the third sweep recorded a single changed
 * page, and reading the latest run as the cohort published "6 of 11 sites" on a twenty-site
 * index. The view is correct for what it answers, which is what a given run found. It is the
 * wrong question for a page describing the cohort now.
 */

export type CohortRow = CohortSummary;

export type DomainRow = {
  domain: string;
  cohort: string;
  method: string;
  readable: boolean;
  failure_reason: string | null;
  observed_at: string;
};

export type IndexPayload = {
  state: SweepState;
  /** Remaining lifetime at verification, independent of the visitor's clock. */
  remainingMs: number;
  cohorts: CohortRow[];
  domains: DomainRow[];
  /** Null when no sweep has ever completed, which the page must say rather than imply zero. */
  lastRun: { finished_at: string | null; attempted: number; status: string } | null;
};

export const EMPTY: IndexPayload = {
  state: "unavailable",
  remainingMs: 0,
  cohorts: [],
  domains: [],
  lastRun: null,
};

export const getIndex = createServerFn({ method: "GET" }).handler(
  async (): Promise<IndexPayload> => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const deadline = AbortSignal.timeout(6_000);
      // Reading the old completed run while an unfinished run is changing
      // domain_latest would splice together two different snapshots. Check the
      // newest start on both sides of the view read, including unfinished runs.
      const latest = async () => {
        const data = measuredRows(
          await supabaseAdmin
            .from("sweep_runs")
            .select(
              "id, started_at, finished_at, status, cohorts, attempted, succeeded, failed, blocked, inserted",
              { count: "exact" },
            )
            .order("started_at", { ascending: false })
            .limit(2)
            .retry(false)
            .abortSignal(deadline),
          2,
        );
        if (!data) throw new Error("Could not verify sweep history.");
        const [current, previous] = data;
        if (previous) {
          const start = Date.parse(current.started_at);
          if (
            Date.parse(previous.started_at) >= start ||
            (previous.finished_at && Date.parse(previous.finished_at) > start)
          )
            throw new Error("Overlapping sweeps.");
        }
        return { current, previous };
      };

      const { current: before } = await latest();
      if (before && before.status !== "ok") return EMPTY;
      const domains = measuredRows(
        await supabaseAdmin
          .from("domain_latest")
          .select(
            "domain, target, cohort, method, readable, failure_reason, observed_at, robots_allowed",
            { count: "exact" },
          )
          .retry(false)
          .abortSignal(deadline),
      );
      if (!domains) return EMPTY;
      const { current: run, previous } = await latest();
      if (before?.id !== run?.id || before?.finished_at !== run?.finished_at) return EMPTY;

      const checkedAt = Date.now();
      const state = sweepState(run, domains, checkedAt, previous);
      if (state !== "current" || !run.finished_at) return { ...EMPTY, state };

      // The view has nullable generated types. sweepState validates the values
      // before the public fields leave this function.
      const rows = domains
        .map(
          ({ domain, cohort, method, readable, failure_reason, observed_at }) =>
            ({ domain, cohort, method, readable, failure_reason, observed_at }) as DomainRow,
        )
        .sort((a, b) => a.cohort.localeCompare(b.cohort) || a.domain.localeCompare(b.domain));
      const { finished_at, attempted, status } = run;
      return {
        state,
        // Equality at eight days is valid through this millisecond.
        remainingMs: Date.parse(finished_at) + MAX_SWEEP_AGE - checkedAt + 1,
        cohorts: aggregate(rows),
        domains: rows,
        lastRun: { finished_at, attempted, status },
      };
    } catch {
      console.error("[index] Sweep verification unavailable");
      return EMPTY;
    }
  },
);
