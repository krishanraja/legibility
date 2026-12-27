import { describe, expect, it } from "vitest";
import { code128, PATTERNS, START_B, STOP } from "./code128";

/**
 * Read bars back to text the way a scanner does: rebuild the run of bar and space widths,
 * split it into symbols, look each one up, and refuse a wrong start, stop or checksum.
 */
function decode(bars: { x: number; w: number }[], modules: number): string {
  const runs: number[] = [];
  bars.forEach((bar, i) => {
    runs.push(bar.w);
    const next = i + 1 < bars.length ? bars[i + 1].x : modules;
    if (next > bar.x + bar.w) runs.push(next - bar.x - bar.w);
  });
  const widths = runs.join("");
  if (widths.slice(-7) !== STOP) throw new Error("no stop pattern");
  const symbols = widths.slice(0, -7).match(/.{6}/g) ?? [];
  const values = symbols.map((s) => {
    const value = (PATTERNS as readonly string[]).indexOf(s);
    if (value < 0) throw new Error(`unknown symbol ${s}`);
    return value;
  });
  if (values[0] !== START_B) throw new Error("not code set B");
  const data = values.slice(1, -1);
  const sum = data.reduce((total, value, i) => total + value * (i + 1), START_B) % 103;
  if (sum !== values[values.length - 1]) throw new Error("checksum does not match");
  return data.map((value) => String.fromCharCode(value + 32)).join("");
}

describe("the Code 128 table", () => {
  it("holds 106 different symbols, each 11 modules of three bars and three spaces", () => {
    expect(PATTERNS.length).toBe(106);
    expect(new Set(PATTERNS).size).toBe(106);
    for (const pattern of PATTERNS) {
      expect(pattern).toMatch(/^[1-4]{6}$/);
      expect(
        [...pattern].reduce((sum, w) => sum + Number(w), 0),
        pattern,
      ).toBe(11);
      // Bars are the 1st, 3rd and 5th runs. Every symbol has an even number of dark modules.
      expect((Number(pattern[0]) + Number(pattern[2]) + Number(pattern[4])) % 2, pattern).toBe(0);
    }
  });

  it("matches the standard's start B, checksum-24 and stop symbols", () => {
    expect(PATTERNS[START_B]).toBe("211214");
    expect(PATTERNS[24]).toBe("311222");
    expect(STOP).toBe("2331112");
  });
});

describe("code128", () => {
  it("encodes legibility.io as 178 modules with checksum 24", () => {
    const symbol = code128("legibility.io")!;
    expect(symbol.modules).toBe(178);
    expect(symbol.checksum).toBe(24);
    expect(symbol.bars[0]).toEqual({ x: 0, w: 2 });
    // 13 characters, a start and a checksum at three bars each, and four in the stop.
    expect(symbol.bars.length).toBe(15 * 3 + 4);
    const last = symbol.bars[symbol.bars.length - 1];
    expect(last.x + last.w).toBe(178);
  });

  it.each([
    "legibility.io",
    "my-shop.example.co.uk",
    "xn--bcher-kva.example",
    "a-very-long-host-name-for-a-shop.with-several-labels.example",
    "Mixed Case 123 ~!",
  ])("reads %s back from its bars", (text) => {
    const symbol = code128(text)!;
    expect(symbol.modules).toBe(11 * (text.length + 3) + 2);
    expect(decode(symbol.bars, symbol.modules)).toBe(text);
  });

  it("carries a 60 character host", () => {
    const host = "a-very-long-host-name-for-a-shop.with-several-labels.example";
    expect(host.length).toBe(60);
    expect(code128(host)!.modules).toBe(11 * 60 + 35);
  });

  it("keeps every bar and space between one and four modules", () => {
    const { bars, modules } = code128("legibility.io")!;
    bars.forEach((bar, i) => {
      expect(bar.w).toBeGreaterThanOrEqual(1);
      expect(bar.w).toBeLessThanOrEqual(4);
      const next = i + 1 < bars.length ? bars[i + 1].x : modules;
      if (i + 1 < bars.length) {
        expect(next - bar.x - bar.w).toBeGreaterThanOrEqual(1);
        expect(next - bar.x - bar.w).toBeLessThanOrEqual(4);
      }
    });
  });

  it("refuses what code set B cannot carry", () => {
    expect(code128("")).toBeNull();
    expect(code128("bücher.example")).toBeNull();
    expect(code128("tab\there")).toBeNull();
    expect(code128("例え.jp")).toBeNull();
  });

  it("is caught by the decoder when a bar is wrong", () => {
    const symbol = code128("legibility.io")!;
    const bars = symbol.bars.map((bar) => ({ ...bar }));
    // Swap the first data symbol for another valid one: the checksum no longer matches.
    const other = code128("megibility.io")!;
    for (let i = 3; i < 6; i++) bars[i] = { ...other.bars[i] };
    expect(() => decode(bars, symbol.modules)).toThrow();
  });
});
