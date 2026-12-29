import { describe, expect, it } from "vitest";
import { captureHash, captureStatement, parseCapture } from "./capture-statement";

const input = {
  id: "abcdefghijklmnopqrstuv",
  page: "https://shop.example/lamp",
  shop: "shop.example",
  page_kind: "product" as const,
  source: "check" as const,
  read_at: "2026-12-29T12:00:00.000Z",
  page_sha256: "a".repeat(64),
  seen: {
    title: "Lamp",
    price: "£60",
    stock: "In stock",
    shipping: null,
    returns: null,
    checkout: null,
  },
  agent: {
    title: "Lamp",
    price: "60",
    stock: "InStock",
    shipping: null,
    returns: null,
    checkout: null,
    currency: "GBP",
    availability: "InStock",
  },
  robots: { allowed: true, detail: "allowed" },
  worker: null,
};

describe("a capture statement", () => {
  it("hashes the same text every time and reads back", () => {
    const text = captureStatement(input);
    expect(captureHash(text)).toHaveLength(64);
    expect(parseCapture(text).page).toBe(input.page);
    expect(captureStatement(input)).toBe(text);
  });

  it("refuses another kind of statement", () => {
    expect(() => parseCapture('{"v":1,"kind":"page","id":"x"}')).toThrow(/Not a capture/);
    expect(() => parseCapture('{"v":2,"kind":"capture","id":"x"}')).toThrow(/Not a capture/);
    expect(() => parseCapture('{"v":1,"kind":"capture","id":1}')).toThrow(/Not a capture/);
  });
});
