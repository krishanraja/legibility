import { describe, expect, it } from "vitest";

import { nextObservation, type StoredObservation } from "./observation-series";

const BLOCKED = { method: "http", envelope_hash: "blocked", readable: false };
const READABLE = { method: "http", envelope_hash: "readable", readable: true };

/** Sweep a site through a sequence of states, storing what is news. Newest first. */
function sweep(states: (typeof BLOCKED)[], from: (typeof BLOCKED)[] = []) {
  return states.reduce<(typeof BLOCKED)[]>((rows, seen) => {
    const row = nextObservation(seen, rows.slice(0, 2));
    return row ? [row, ...rows] : rows;
  }, from);
}

describe("nextObservation", () => {
  it("stores the first sight of a site with its own content hash", () => {
    expect(nextObservation(BLOCKED, [])).toBe(BLOCKED);
  });

  it("adds nothing when the site is unchanged, however often it is swept", () => {
    expect(sweep([BLOCKED, BLOCKED, BLOCKED])).toHaveLength(1);
    expect(sweep([BLOCKED, READABLE, READABLE, READABLE])).toHaveLength(2);
  });

  it("stores a site that changes back, under a hash the unique index has not seen", () => {
    const rows = sweep([BLOCKED, READABLE, BLOCKED, BLOCKED, READABLE, BLOCKED]);
    expect(rows.map((r) => r.readable)).toEqual([false, true, false, true, false]);
    expect(new Set(rows.map((r) => r.envelope_hash)).size).toBe(rows.length);
  });

  it("picks up from rows written before the chain", () => {
    const old: StoredObservation[] = [READABLE, BLOCKED];
    expect(nextObservation(READABLE, old)).toBeNull();
    expect(nextObservation(BLOCKED, old)).toMatchObject({ readable: false });
  });

  it("treats a different method as a change", () => {
    expect(nextObservation({ ...BLOCKED, method: "none" }, [BLOCKED])).not.toBeNull();
  });
});
