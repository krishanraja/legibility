import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getIndex } from "./index.functions";
import cohortData from "@/data/cohorts.json";
import { sweepState, MAX_SWEEP_AGE } from "./index-freshness";

const now = Date.parse("2026-12-22T12:00:00Z");
const rows = cohortData.cohorts.flatMap((c) =>
  c.sites.map((s) => ({
    ...s,
    cohort: c.id,
    readable: true,
    method: "jsonld",
    robots_allowed: true,
    failure_reason: null,
    observed_at: "2026-11-01T00:00:00Z",
  })),
);
const run = {
  id: "fixture",
  status: "ok",
  cohorts: cohortData.cohorts.map((c) => c.id),
  started_at: "2026-12-22T11:59:55.123+00:00",
  finished_at: new Date(now).toISOString(),
  attempted: rows.length,
  succeeded: rows.length,
  failed: 0,
  blocked: 0,
  inserted: 0,
};

describe("the public sweep", () => {
  it("dates a full sweep by completion, even when nothing changed in weeks", () => {
    expect(sweepState(undefined, [], now)).toBe("empty");
    expect(sweepState(undefined, rows, now)).toBe("unavailable");
    expect(sweepState(run, rows, now)).toBe("current");
    expect(sweepState(run, rows, now - 1)).toBe("unavailable");
    expect(sweepState(run, rows, NaN)).toBe("unavailable");
    expect(sweepState({ ...run, started_at: "2026-12-22T11:40:00Z" }, rows, now)).toBe("current");
    expect(sweepState({ ...run, started_at: "2026-12-22T11:39:59.999999Z" }, rows, now)).toBe(
      "unavailable",
    );
    expect(MAX_SWEEP_AGE).toBe(8 * 86_400_000);
    expect(sweepState(run, rows, now + MAX_SWEEP_AGE)).toBe("current");
    expect(sweepState(run, rows, now + MAX_SWEEP_AGE + 1)).toBe("stale");
  });

  it("does not bless an incomplete, inconsistent or unsuccessful run", () => {
    for (const patch of [
      { status: "failed" },
      { status: "capped" },
      { status: "running" },
      { finished_at: null },
      { attempted: 1 },
      { finished_at: "oops" },
      { finished_at: "2026-02-30T12:00:00Z" },
      { started_at: new Date(now + 1).toISOString() },
      { cohorts: ["news", "news"] },
      { cohorts: ["news", "other"] },
      { cohorts: [] },
      { succeeded: 1 },
      { failed: 2 },
      { blocked: 1 },
      { inserted: 1 },
    ]) {
      expect(sweepState({ ...run, ...patch }, rows, now), JSON.stringify(patch)).toBe(
        "unavailable",
      );
    }
  });

  it("distinguishes a live predecessor from an abandoned run before a supervised retry", () => {
    const older = {
      id: "older",
      started_at: "2026-12-22T11:58:00Z",
      finished_at: null,
      status: "running",
    };
    const result = (changes: Record<string, unknown>) =>
      sweepState(run, rows, now, { ...older, ...changes });
    const atLimit = "2026-12-22T11:39:55.123Z";
    expect(result({ started_at: atLimit })).toBe("current");
    expect(result({ status: "failed", finished_at: run.started_at })).toBe("current");
    for (const changes of [
      {},
      { started_at: "2026-12-22T11:39:55.123001Z" },
      { started_at: run.started_at },
      { id: run.id },
      { status: "ok" },
      { status: "bad" },
      { finished_at: atLimit },
      { status: "ok", finished_at: atLimit },
      { status: "failed", finished_at: "2026-12-22T11:59:55.123001Z" },
    ]) {
      expect(result(changes)).toBe("unavailable");
    }
    for (const finished_at of ["2026-12-22T12:00:00.000001Z", "2026-12-22T12:00:00.0000001Z"]) {
      expect(sweepState({ ...run, finished_at }, rows, now)).toBe("unavailable");
    }
  });

  it("rejects mixed snapshots, missing targets, incorrect or ambiguous evidence", () => {
    expect(sweepState(run, rows.slice(1), now)).toBe("unavailable");
    expect(sweepState(run, [...rows, rows[0]], now)).toBe("unavailable");
    for (const patch of [
      rows[1],
      { observed_at: "oops" },
      { observed_at: new Date(now + 1).toISOString() },
      { observed_at: "2026-12-22T11:59:59Z" },
      { failure_reason: "error" },
      { readable: false },
      { readable: "false" },
      { target: "changed" },
      { method: "" },
      { method: "none" },
      { robots_allowed: false },
    ]) {
      expect(
        sweepState(run, [{ ...rows[0], ...patch }, ...rows.slice(1)], now),
        JSON.stringify(patch),
      ).toBe("unavailable");
    }
  });

  it("matches the stored insert count and includes inconclusive rows only within the outage limit", () => {
    const results = [
      "robots_disallowed",
      "blocked",
      "timeout",
      "error",
      "timeout",
      "error",
      "timeout",
    ];
    const read = (reasons: string[], changes = {}) =>
      sweepState(
        {
          ...run,
          succeeded: rows.length - reasons.length,
          failed: reasons.length,
          blocked: 1,
          inserted: reasons.length,
        },
        rows.map((row, i) =>
          i < reasons.length
            ? {
                ...row,
                readable: false,
                method: "none",
                robots_allowed: reasons[i] !== "robots_disallowed",
                failure_reason: reasons[i],
                observed_at: run.started_at,
                ...changes,
              }
            : row,
        ),
        now,
      );
    expect(read(results)).toBe("current");
    expect(read([...results, "error"])).toBe("unavailable");
    expect(read(["blocked", "other"])).toBe("unavailable");
    for (const product of ["low_confidence", "not_a_product"])
      expect(read(["blocked", product])).toBe("unavailable");
    expect(read(["blocked"], { robots_allowed: false })).toBe("unavailable");
    expect(read(["blocked"], { method: "jsonld" })).toBe("unavailable");
  });
});

// Exercise the server function through the Supabase client's real PostgREST
// query builder. Only the wire and framework wrapper are simulated.
const wire = vi.hoisted(() => vi.fn<typeof fetch>());
const responseHeader = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: responseHeader }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn }),
}));
vi.mock("@/integrations/supabase/client.server", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabaseAdmin: createClient("https://fixture.invalid", "local-only", {
      global: { fetch: wire },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    }),
  };
});

describe("the published snapshot", () => {
  function reply(records: unknown[], total = records.length) {
    const range = records.length ? `0-${records.length - 1}` : "*";
    wire.mockResolvedValueOnce(
      Response.json(records, {
        headers: { "content-range": `${range}/${total}` },
      }),
    );
  }
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(now);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    wire.mockReset();
    responseHeader.mockReset();
  });
  it("reads the newest run on both sides of an exact view and returns only public fields", async () => {
    reply([run]);
    reply(rows.map((r) => ({ ...r, detail: "internal only" })));
    reply([run]);
    const result = await getIndex();
    expect(result.state).toBe("current");
    expect(responseHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(result.remainingMs).toBe(MAX_SWEEP_AGE + 1);
    expect(result.domains).toHaveLength(rows.length);
    expect(result.domains[0]).not.toHaveProperty("target");
    expect(result.domains[0]).not.toHaveProperty("robots_allowed");
    expect(result.domains[0]).not.toHaveProperty("detail");
    expect(result.lastRun).not.toHaveProperty("id");
    const queries = wire.mock.calls.map(([url]) => new URL(String(url)));
    expect(queries.map((q) => q.pathname)).toEqual([
      "/rest/v1/sweep_runs",
      "/rest/v1/domain_latest",
      "/rest/v1/sweep_runs",
    ]);
    expect(queries[0].searchParams.get("order")).toBe("started_at.desc");
    expect(queries[0].searchParams.has("finished_at")).toBe(false);
    expect(
      wire.mock.calls.every(
        ([, init]) => new Headers(init?.headers).get("prefer") === "count=exact",
      ),
    ).toBe(true);
  });
  it("expires one millisecond past the inclusive boundary without sending stale rows", async () => {
    for (const elapsed of [MAX_SWEEP_AGE - 1, MAX_SWEEP_AGE, MAX_SWEEP_AGE + 1]) {
      vi.mocked(Date.now).mockReturnValue(now + elapsed);
      reply([run]);
      reply(rows);
      reply([run]);
      const live = elapsed <= MAX_SWEEP_AGE;
      const data = await getIndex();
      expect(data.state).toBe(live ? "current" : "stale");
      expect(data.remainingMs).toBe(live ? MAX_SWEEP_AGE + 1 - elapsed : 0);
      expect(data.domains).toHaveLength(live ? rows.length : 0);
      expect(responseHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    }
  });
  it("requires two confirmed empty reads before reporting the first-run state", async () => {
    reply([]);
    reply([]);
    reply([]);
    expect((await getIndex()).state).toBe("empty");
    reply([], 1);
    expect((await getIndex()).state).toBe("unavailable");
    reply([run]);
    reply(rows, rows.length + 1);
    expect((await getIndex()).state).toBe("unavailable");
  });
  it("withholds a changed method from an overlapping unfinished writer", async () => {
    const previous = {
      id: "older",
      status: "running",
      started_at: "2026-12-22T11:59:54.000Z",
      finished_at: null,
    };
    reply([run, previous]);
    reply(
      rows.map((r, i) => (i ? r : { ...r, method: "opengraph", observed_at: previous.started_at })),
    );
    reply([run, previous]);
    expect((await getIndex()).state).toBe("unavailable");
  });

  it("hides overlapping, in-progress or changed runs", async () => {
    reply([run, { ...run, id: "older", started_at: "2026-12-22T11:59:00Z" }]);
    expect((await getIndex()).state).toBe("unavailable");
    reply([{ ...run, status: "running", finished_at: null }]);
    expect((await getIndex()).state).toBe("unavailable");
    reply([run]);
    reply(rows);
    reply([{ ...run, id: "newer" }]);
    expect((await getIndex()).state).toBe("unavailable");
  });
});
