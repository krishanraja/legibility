import { describe, expect, it } from "vitest";
import { captureStatement } from "./capture-statement";
import { evidenceJson } from "./evidence-pack";
import { fingerprint } from "./seal";

const statement = captureStatement({
  id: "abcdefghijklmnopqrstuv",
  page: "https://shop.example/lamp",
  shop: "shop.example",
  page_kind: "product",
  source: "check",
  read_at: "2026-12-29T12:00:00.000Z",
  page_sha256: "b".repeat(64),
  seen: {
    title: "Lamp <x>",
    price: "£60",
    stock: null,
    shipping: null,
    returns: "30 days",
    checkout: null,
  },
  agent: {
    title: "Lamp",
    price: "60",
    stock: null,
    shipping: null,
    returns: null,
    checkout: null,
    currency: "GBP",
    availability: null,
  },
  robots: { allowed: true, detail: "robots.txt allowed this read" },
  worker: null,
});
const record = {
  id: "abcdefghijklmnopqrstuv",
  statement,
  sha256: fingerprint(statement),
  stamp: "c3RhbXA=",
  stamped_at: "2026-12-29T12:00:01.000Z",
};

describe("an evidence pack", () => {
  it("puts the facts, the hash, the comparison and the check steps in one place", () => {
    const json = evidenceJson(record);
    expect(json.sha256).toBe(record.sha256);
    expect(json.statement).toBe(statement);
    expect(json.limits).toMatch(/does not prove/);
    expect(json.verify.join(" ")).toMatch(/openssl ts -verify/);
    expect(json.disputes.map((note) => [note.topic, note.match])).toEqual([
      ["price", "same"],
      ["item", "different"],
      ["stock", "neither"],
      ["returns", "page_only"],
      ["shipping", "neither"],
      ["checkout", "neither"],
    ]);
  });

  it("refuses a statement that does not match its hash", () => {
    expect(() => evidenceJson({ ...record, sha256: "c".repeat(64) })).toThrow(/hash/);
  });
});
