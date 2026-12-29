import { describe, expect, it } from "vitest";
import { captureStatement } from "./capture-statement";
import { evidenceHtml, evidenceJson, statementOf } from "./evidence-pack";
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
  it("puts the facts, the hash and the check steps in JSON and HTML", () => {
    const json = evidenceJson(record);
    expect(json.sha256).toBe(record.sha256);
    expect(json.limits).toMatch(/does not prove/);
    expect(json.verify.join(" ")).toMatch(/openssl ts -verify/);
    const html = evidenceHtml(record);
    expect(html).toContain("Lamp &lt;x&gt;");
    expect(html).toContain("does not prove that a buyer agreed");
    expect(html).toContain(record.sha256);
    expect(statementOf(record).shop).toBe("shop.example");
    const same = captureStatement({
      id: "abcdefghijklmnopqrstuv",
      page: "https://shop.example/lamp",
      shop: "shop.example",
      page_kind: "product",
      source: "check",
      read_at: "2026-12-29T12:00:00.000Z",
      page_sha256: "b".repeat(64),
      seen: {
        title: "Lamp",
        price: "60",
        stock: null,
        shipping: null,
        returns: null,
        checkout: null,
      },
      agent: {
        title: "Lamp",
        price: "60",
        stock: null,
        shipping: null,
        returns: null,
        checkout: null,
        currency: null,
        availability: null,
      },
      robots: { allowed: true, detail: "allowed" },
      worker: null,
    });
    expect(
      evidenceHtml({
        ...record,
        statement: same,
        sha256: fingerprint(same),
      }),
    ).toContain("same");
  });

  it("refuses a statement that does not match its hash", () => {
    expect(() => evidenceJson({ ...record, sha256: "c".repeat(64) })).toThrow(/hash/);
  });
});
