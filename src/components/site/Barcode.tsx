import type { CSSProperties } from "react";
import { code128 } from "@/lib/code128";

/** The quiet zone the standard asks for, in modules, kept inside the drawing on both sides. */
export const QUIET = 10;

/**
 * A real Code 128 barcode of `text`, drawn as one server-rendered SVG. A scanner pointed at
 * the screen reads the text back.
 *
 * Draw it only for an address the page is really about: the site's own, or a domain that was
 * just checked. Never recolour it, animate it, crop it or lay anything over it, and never
 * shrink the white margin: each of those can stop it scanning. It stretches to the width it
 * is given, and every bar stretches with it, so the proportions a scanner needs are kept.
 *
 * `letters` spells the text underneath in equal columns across the bars. That row is for the
 * eye only. The drawing's title already names what it reads.
 *
 * `decorative` hides the drawing from a screen reader, for a place where the same address is
 * text right beside it and the drawing can shrink to nothing.
 *
 * Returns nothing for text the symbol cannot carry (empty, or outside printable ASCII).
 */
export function Barcode({
  text,
  letters = false,
  decorative = false,
  className,
}: {
  text: string;
  letters?: boolean;
  decorative?: boolean;
  className?: string;
}) {
  const symbol = code128(text);
  if (!symbol) return null;
  const width = symbol.modules + 2 * QUIET;
  return (
    <div
      className={className ? `barcode ${className}` : "barcode"}
      // How many modules wide the drawing is, so a stylesheet can tell whether the space it
      // has leaves each bar wide enough to scan.
      style={{ "--modules": width } as CSSProperties}
    >
      <svg
        {...(decorative ? { "aria-hidden": true } : { role: "img" })}
        viewBox={`0 0 ${width} 100`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        {!decorative && <title>{`Barcode that reads ${text}`}</title>}
        <rect width={width} height="100" fill="#FFFFFF" />
        {symbol.bars.map((bar) => (
          <rect key={bar.x} x={bar.x + QUIET} y="0" width={bar.w} height="100" fill="#0B0B0B" />
        ))}
      </svg>
      {letters && (
        <div
          aria-hidden
          className="barcode-letters"
          style={{
            gridTemplateColumns: `repeat(${text.length}, minmax(0, 1fr))`,
            paddingInline: `${(QUIET / width) * 100}%`,
          }}
        >
          {[...text].map((char, i) => (
            <span key={i}>{char}</span>
          ))}
        </div>
      )}
    </div>
  );
}
