import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { code128 } from "@/lib/code128";
import { Barcode, QUIET } from "./Barcode";

const rects = (html: string) =>
  [...html.matchAll(/<rect x="(\d+)" y="0" width="(\d+)" height="100" fill="#0B0B0B"/g)].map(
    (m) => ({ x: Number(m[1]), w: Number(m[2]) }),
  );

describe("the barcode drawing", () => {
  it("keeps a ten module white margin on both sides, inside the drawing", () => {
    const html = renderToStaticMarkup(<Barcode text="legibility.io" />);
    expect(QUIET).toBe(10);
    expect(html).toContain('viewBox="0 0 198 100"');
    expect(html).toContain('<rect width="198" height="100" fill="#FFFFFF"');
    const bars = rects(html);
    expect(bars[0].x).toBe(10);
    const last = bars[bars.length - 1];
    expect(198 - (last.x + last.w)).toBe(10);
  });

  it("draws exactly the encoder's bars, in ink on white, stretched without blur", () => {
    const html = renderToStaticMarkup(<Barcode text="my-shop.example" />);
    const symbol = code128("my-shop.example")!;
    expect(rects(html)).toEqual(symbol.bars.map((bar) => ({ x: bar.x + QUIET, w: bar.w })));
    expect(html).toContain(`viewBox="0 0 ${symbol.modules + 20} 100"`);
    expect(html).toContain('preserveAspectRatio="none"');
    expect(html).toContain('shape-rendering="crispEdges"');
    const fills = new Set([...html.matchAll(/fill="([^"]+)"/g)].map((m) => m[1]));
    expect(fills).toEqual(new Set(["#FFFFFF", "#0B0B0B"]));
  });

  it("tells the stylesheet how many modules wide it is", () => {
    const html = renderToStaticMarkup(<Barcode text="legibility.io" />);
    expect(html).toContain('style="--modules:198"');
  });

  it("names what it reads, for someone who cannot see it", () => {
    const html = renderToStaticMarkup(<Barcode text="legibility.io" />);
    expect(html).toContain('role="img"');
    expect(html).toContain("<title>Barcode that reads legibility.io</title>");
  });

  it("stays silent where the same address is text beside it", () => {
    const html = renderToStaticMarkup(<Barcode text="legibility.io" decorative />);
    expect(html).toContain('<svg aria-hidden="true"');
    expect(html).not.toContain("role=");
    expect(html).not.toContain("<title>");
  });

  it("spells the text underneath for the eye only, one equal column a character", () => {
    const html = renderToStaticMarkup(<Barcode text="legibility.io" letters />);
    const row = /<div aria-hidden="true" class="barcode-letters"[^>]*>(.*?)<\/div>/.exec(html);
    expect(row).not.toBeNull();
    expect(row![0]).toContain("repeat(13, minmax(0, 1fr))");
    expect([...row![1].matchAll(/<span>(.)<\/span>/g)].map((m) => m[1]).join("")).toBe(
      "legibility.io",
    );
    expect(renderToStaticMarkup(<Barcode text="legibility.io" />)).not.toContain("barcode-letters");
  });

  it("draws nothing for text the symbol cannot carry", () => {
    expect(renderToStaticMarkup(<Barcode text="" />)).toBe("");
    expect(renderToStaticMarkup(<Barcode text="bücher.example" />)).toBe("");
  });
});
