import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";

/**
 * A link drawn as a button must be readable on an ink band.
 *
 * `.band-ink a` paints a link gold. It once stood outside every CSS layer, where it beat the
 * button's own colours: a gold button on ink had gold words on gold.
 */

const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The stylesheet without its layers: these rules beat every utility class, whatever they select. */
function outsideLayers(source: string): string {
  let out = source;
  for (let at = out.indexOf("@layer"); at >= 0; at = out.indexOf("@layer", at)) {
    let depth = 0;
    let end = out.indexOf("{", at);
    do {
      if (out[end] === "{") depth++;
      if (out[end] === "}") depth--;
      end++;
    } while (depth > 0);
    out = out.slice(0, at) + out.slice(end);
  }
  return out;
}

const VARIANTS = [
  "default",
  "gold",
  "destructive",
  "outline",
  "secondary",
  "ghost",
  "link",
] as const;

/** The words and the ground of a variant on an ink band, at rest or under the pointer. */
function onInk(variant: (typeof VARIANTS)[number], hover: boolean) {
  const classes = buttonVariants({ variant }).split(/\s+/);
  const last = (prefix: "text" | "bg") => {
    const colour = new RegExp(
      `^${prefix}-(ink|gold|background|transparent|secondary|destructive|destructive-foreground)$`,
    );
    const states = ["", "in-[.band-ink]:", ...(hover ? ["hover:", "in-[.band-ink]:hover:"] : [])];
    return states.reduce((found, state) => {
      const hit = classes
        .filter((c) => c.startsWith(state))
        .map((c) => colour.exec(c.slice(state.length))?.[1])
        .find(Boolean);
      return hit ?? found;
    }, "transparent");
  };
  const ground = last("bg");
  return { words: last("text"), ground: ground === "transparent" ? "ink" : ground };
}

describe("a button link on an ink band", () => {
  it("is not painted gold by a rule that beats the button's own colours", () => {
    expect(css).toMatch(/\.band-ink a\s*\{\s*color: var\(--gold\);/);
    expect(outsideLayers(css)).not.toMatch(/\.band-ink a\b/);
  });

  it.each(VARIANTS)("%s has words that differ from its ground, at rest and on hover", (variant) => {
    for (const hover of [false, true]) {
      const { words, ground } = onInk(variant, hover);
      expect(words, `${variant}${hover ? ", hover" : ""}`).not.toBe("transparent");
      expect(words, `${variant}${hover ? ", hover" : ""}`).not.toBe(ground);
    }
  });
});
