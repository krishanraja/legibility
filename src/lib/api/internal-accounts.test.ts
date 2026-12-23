import { describe, expect, it } from "vitest";

import {
  INTERNAL_CLASSES,
  measuredRows,
  currentWeek,
  internalListErrorMessage,
  isInternalClass,
  parseAccountIdentifier,
  summariseWeek,
} from "./internal-accounts";

// Synthetic and built at run time, on the reserved .invalid domain, so no address is ever
// written into this file.
const SYNTHETIC_ADDRESS = ["Someone", "Example.INVALID"].join("@");

describe("internal classes", () => {
  it("are exactly the eight the brief names", () => {
    expect([...INTERNAL_CLASSES]).toEqual([
      "krish",
      "engine",
      "testbench",
      "directory_test",
      "registry",
      "ci",
      "demo",
      "smoke",
    ]);
  });

  it("accepts each class and nothing else", () => {
    for (const c of INTERNAL_CLASSES) expect(isInternalClass(c)).toBe(true);
    expect(isInternalClass("friend")).toBe(false);
    expect(isInternalClass("")).toBe(false);
    expect(isInternalClass(undefined)).toBe(false);
    expect(isInternalClass(3)).toBe(false);
  });
});

describe("parseAccountIdentifier", () => {
  it("reads an account id, lowercased", () => {
    expect(parseAccountIdentifier("  0F8FAD5B-D9CB-469F-A165-70867728950E ")).toEqual({
      kind: "id",
      id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    });
  });

  it("reads a sign-in address, lowercased", () => {
    expect(parseAccountIdentifier(` ${SYNTHETIC_ADDRESS} `)).toEqual({
      kind: "email",
      email: SYNTHETIC_ADDRESS.toLowerCase(),
    });
  });

  it("refuses anything else", () => {
    expect(parseAccountIdentifier("")).toBeNull();
    expect(parseAccountIdentifier("not an id")).toBeNull();
    expect(parseAccountIdentifier("0f8fad5b-d9cb-469f-a165")).toBeNull();
    expect(parseAccountIdentifier("a@b")).toBeNull();
  });
});

describe("internalListErrorMessage", () => {
  it("names the internal-key rule", () => {
    expect(
      internalListErrorMessage({ code: "23514", message: "internal_key_on_external_account" }),
    ).toBe("That key's account is not on the internal list. Add the account first.");
  });

  it("names an unknown class", () => {
    expect(internalListErrorMessage({ code: "23514", message: "violates check constraint" })).toBe(
      "That is not one of the internal classes.",
    );
  });

  it("names a missing account or key", () => {
    expect(internalListErrorMessage({ code: "23503", message: null })).toBe(
      "No account or key with that id.",
    );
  });

  it("falls back without echoing anything", () => {
    expect(internalListErrorMessage({ code: "XX000", message: "secret detail" })).toBe(
      "That did not save.",
    );
    expect(internalListErrorMessage(null)).toBe("That did not save.");
    expect(internalListErrorMessage(undefined)).toBe("That did not save.");
    expect(internalListErrorMessage({})).toBe("That did not save.");
  });
});

describe("summariseWeek", () => {
  it("counts keys and their trusted reads", () => {
    expect(
      summariseWeek([
        { iso_week: "2026-W45", week_start: "2026-11-02", key_id: "k1", trusted_reads: 3 },
        { iso_week: "2026-W45", week_start: "2026-11-02", key_id: "k2", trusted_reads: "2" },
      ]),
    ).toEqual({ isoWeek: "2026-W45", keys: 2, trustedReads: 5 });
  });

  it("says nothing about the week when there are no rows", () => {
    expect(summariseWeek([])).toEqual({ isoWeek: null, keys: 0, trustedReads: 0 });
  });
});

describe("measuredRows", () => {
  it("keeps an exact zero distinct from outage, missing totals and page truncation, then recovers", () => {
    const one = [{ trusted_reads: 1 }];
    expect(measuredRows({ status: 200, data: [], count: 0, error: null })).toEqual([]);
    expect(measuredRows({ status: 202, data: [], count: 0, error: null })).toBeNull();
    expect(measuredRows({ status: 202, data: one, count: 1, error: null })).toBeNull();
    expect(measuredRows({ status: 206, data: one, count: 1, error: null })).toBeNull();
    expect(measuredRows({ status: 200, data: null, count: 0, error: null })).toBeNull();
    expect(
      measuredRows({ status: 200, data: [], count: 0, error: { message: "offline" } }),
    ).toBeNull();
    expect(measuredRows({ status: 200, data: [], count: null, error: null })).toBeNull();
    expect(measuredRows({ status: 200, data: one, count: 2, error: null })).toBeNull();
    const partial = { status: 206, data: one, count: 2, error: null };
    expect(measuredRows(partial, 1)).toEqual(one);
    expect(measuredRows(partial)).toBeNull();
    expect(measuredRows({ ...partial, status: 200 }, 1)).toEqual(one);
    expect(measuredRows({ ...partial, count: 2.5 }, 1)).toBeNull();
    expect(measuredRows({ ...partial, count: Number.MAX_SAFE_INTEGER + 1 }, 1)).toBeNull();
    expect(measuredRows({ ...partial, status: 202 }, 1)).toBeNull();
    for (let cycle = 0; cycle < 2; cycle++)
      expect(measuredRows({ status: 200, data: one, count: 1, error: null })).toEqual(one);
  });
});

describe("currentWeek", () => {
  const now = new Date("2027-01-03T23:59:59Z");
  const row = {
    iso_week: "2026-W53",
    week_start: "2026-12-28",
    key_id: "32f65a10-daca-4a40-9a22-851cda16df90",
    trusted_reads: "2",
  };
  it("uses the UTC ISO week across New Year and checks the row date and label", () => {
    expect(currentWeek([row], now)).toEqual({ isoWeek: "2026-W53", keys: 1, trustedReads: 2 });
    expect(currentWeek([row], new Date("2027-01-04T00:00:00Z"))).toBeNull();
    expect(currentWeek([{ ...row, iso_week: "2027-W01" }], now)).toBeNull();
    expect(currentWeek([], now)).toEqual({ isoWeek: "2026-W53", keys: 0, trustedReads: 0 });
    expect(
      currentWeek(
        [{ ...row, iso_week: "2026-W01", week_start: "2025-12-29", trusted_reads: 1 }],
        new Date("2026-01-01"),
      )?.keys,
    ).toBe(1);
  });
  it("refuses duplicate keys and malformed rows even when the count matches", () => {
    expect(currentWeek([row, row], now)).toBeNull();
    expect(currentWeek([null], now)).toBeNull();
    expect(currentWeek([{ ...row, key_id: "" }], now)).toBeNull();
    expect(currentWeek([{ ...row, key_id: null }], now)).toBeNull();
    for (const trusted_reads of [
      null,
      "2.5",
      "",
      "bad",
      -1,
      0,
      1.1,
      9e17,
      true,
      "0x12",
      undefined,
    ]) {
      expect(currentWeek([{ ...row, trusted_reads }], now)).toBeNull();
    }
    expect(
      currentWeek(
        [
          row,
          {
            ...row,
            key_id: "32f65a10-daca-4a40-9a22-851cda16df91",
            trusted_reads: Number.MAX_SAFE_INTEGER,
          },
        ],
        now,
      ),
    ).toBeNull();
  });
});
