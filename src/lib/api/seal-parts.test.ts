import { afterEach, describe, expect, it, vi } from "vitest";
import { pageKey } from "./page-key";
import { sealRequest } from "./seal";
import { isOn } from "./switches";

describe("one name for a page", () => {
  it("drops the scheme, www, tracking and the last slash, and keeps the variant", () => {
    const same = [
      "https://www.shop.example/lamp/",
      "http://shop.example/lamp?utm_campaign=sale&gclid=1",
      "https://SHOP.example/lamp#reviews",
    ];
    expect(new Set(same.map(pageKey))).toEqual(new Set(["shop.example/lamp"]));
    expect(pageKey("https://shop.example/lamp?variant=2")).toBe("shop.example/lamp?variant=2");
    expect(pageKey("https://shop.example/")).toBe("shop.example");
  });
});

describe("the switches", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("are off unless the setting says exactly on", () => {
    for (const value of ["", "off", "true", "1"]) {
      vi.stubEnv("LEGIBILITY_LOOKUP", value);
      expect(isOn("lookup")).toBe(false);
    }
    vi.stubEnv("LEGIBILITY_LOOKUP", "on");
    expect(isOn("lookup")).toBe(true);
    expect(isOn("seals")).toBe(false);
    expect(isOn("dailySeal")).toBe(false);
    expect(isOn("namedRecord")).toBe(false);
    expect(isOn("evidenceBilling")).toBe(false);
  });
});

describe("what a seal may say", () => {
  const good = {
    page: "https://shop.example/lamp",
    title: "Lamp",
    seen_at: "2026-12-25T14:59:58.000Z",
    price: null,
    was: null,
    words: ["Up to 50% off everything", "100% wool"],
    files: [{ name: "page.html", bytes: 1, sha256: "a".repeat(64) }],
    tool: "legibility-button/1.0",
  };
  it("takes ordinary sale words, per cent signs included, and refuses an address or a token", () => {
    expect(sealRequest.safeParse(good).success).toBe(true);
    for (const words of [["Hello jo@shop.example"], ["api_key: 12345"], ["x".repeat(301)]])
      expect(sealRequest.safeParse({ ...good, words }).success).toBe(false);
    expect(
      sealRequest.safeParse({ ...good, files: [{ ...good.files[0], name: "../x" }] }).success,
    ).toBe(false);
  });
});
