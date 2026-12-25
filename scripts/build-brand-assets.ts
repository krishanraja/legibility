/**
 * Generate the favicon set, the social cards, the email lockup and the black wordmark from one
 * definition of the mark.
 *
 * The mark is three bars on a base with square ends, the same drawing as
 * src/components/site/Mark.tsx. For an icon it is redrawn on a 32 unit grid with thicker bars,
 * so it survives at 16 pixels, where the header's proportions render as a blur.
 *
 * Rendering needs a Chromium binary, so this is a maintenance script, not a build or CI step.
 * The outputs are committed. Re-run only when the mark or a card changes:
 *
 *   CHROME=/opt/pw-browsers/chromium_headless_shell-1243/chrome-linux/headless_shell \
 *   bun scripts/build-brand-assets.ts
 *
 * Use the headless shell rather than full Chromium: full Chromium in headless mode reserves
 * part of the window for browser chrome, so a 16x16 screenshot comes back clipped.
 *
 * The cards are set in Encode Sans, read from the same package the site serves it from, so a
 * render needs no network.
 *
 * public/email/legibility-logo.png is the earlier lockup on a cream ground. This script no
 * longer writes it. It stays until the hosted sign-in emails are switched to
 * legibility-logo-black.png, because the emails in people's inboxes load it by name.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { code128 } from "../src/lib/code128";

const ROOT = resolve(import.meta.dir, "..");
const PUBLIC = resolve(ROOT, "public");
const ASSETS = resolve(ROOT, "src/assets");

// The sRGB render of the oklch tokens in src/styles.css, so the icons and cards match the page.
// src/test/brand-colours.test.ts fails if a token moves and these do not.
export const INK = "#0B0B0B"; // foreground
export const PAPER = "#FFFFFF"; // background
export const GOLD = "#E9B626"; // gold
export const HAIRLINE = "#C8C8C8"; // hairline
export const MUTED_FOREGROUND = "#595959"; // muted-foreground

/**
 * The glyph on a 32 unit grid: three square-ended bars, the middle one tallest, on a base.
 * Every edge sits on an even unit, so at 16 pixels each bar is two whole pixels with no blur.
 */
function glyph(fill: string): string {
  return [
    `<rect x="6" y="10" width="4" height="12" fill="${fill}"/>`,
    `<rect x="14" y="4" width="4" height="18" fill="${fill}"/>`,
    `<rect x="22" y="8" width="4" height="14" fill="${fill}"/>`,
    `<rect x="4" y="24" width="24" height="4" fill="${fill}"/>`,
  ].join("");
}

/**
 * The mark as an SVG: ink on a white square.
 *  - "tab": for browser tabs (favicon.svg, ico, 16/32 png).
 *  - "full": for apple-touch and manifest "any" icons, with a little more margin.
 *  - "maskable": the glyph inside the central safe zone (80 percent).
 */
export function markSvg(kind: "tab" | "full" | "maskable"): string {
  const bg = `<rect width="32" height="32" fill="${PAPER}"/>`;
  const inner =
    kind === "maskable"
      ? `<g transform="translate(16 16) scale(0.72) translate(-16 -16)">${glyph(INK)}</g>`
      : kind === "full"
        ? `<g transform="translate(16 16) scale(0.86) translate(-16 -16)">${glyph(INK)}</g>`
        : glyph(INK);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${bg}${inner}</svg>\n`;
}

/** The header's mark (Mark.tsx), for the lockups. */
function lineMark(height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 56" height="${height}" fill="${INK}"><rect x="3" y="14" width="6" height="32"/><rect x="14" y="0" width="6" height="46"/><rect x="25" y="8" width="6" height="38"/><rect x="0" y="50" width="34" height="6"/></svg>`;
}

/** A Code 128 barcode of the text as an SVG, with its ten module margin inside the drawing. */
function barcodeSvg(text: string): string {
  const symbol = code128(text);
  if (!symbol) throw new Error(`Code 128 set B cannot carry ${JSON.stringify(text)}`);
  const width = symbol.modules + 20;
  const bars = symbol.bars
    .map((b) => `<rect x="${b.x + 10}" y="0" width="${b.w}" height="100" fill="${INK}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 100" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${width}" height="100" fill="${PAPER}"/>${bars}</svg>`;
}

/** An ICO container holding PNG payloads (supported by every current browser). */
export function icoFromPngs(pngs: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach((p, i) => {
    const o = i * 16;
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, o);
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(p.data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += p.data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

type Card = {
  file: string;
  headline: string;
  body: string;
  notes: string[];
};

const CARDS: Card[] = [
  {
    file: "og.png",
    headline: "Can a machine read your website?",
    body: "Check what a crawler can read on your homepage. See the evidence and find out what to change.",
    notes: ["Free site check", "REST + MCP"],
  },
  {
    file: "og-answers.png",
    headline: "Straight answers for agent builders.",
    body: "How to read a product page, check its sources and use the confidence score before acting on a price.",
    notes: ["MCP", "Product data", "Source checks"],
  },
];

const HOST = "legibility.io";

/** Encode Sans from the package the site serves, with the width axis the headlines need. */
function fontCss(): string {
  const file = resolve(
    ROOT,
    "node_modules/@fontsource-variable/encode-sans/files/encode-sans-latin-standard-normal.woff2",
  );
  return `@font-face{font-family:"Encode Sans Variable";font-weight:100 900;font-stretch:75% 125%;src:url("file://${file}") format("woff2")}`;
}

/**
 * A social card, 1200 by 630: the site's address as a real barcode across the top, the
 * headline in one colour, and a gold bar carrying the address in ink. The barcode is 1188
 * pixels wide, six for each of its 198 modules, so every bar lands on whole pixels.
 */
function cardHtml(c: Card): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontCss()}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1200px;height:630px;background:${PAPER};color:${INK}}
body{display:flex;flex-direction:column;font-family:"Encode Sans Variable",system-ui,sans-serif;font-weight:430}
.bars{width:1188px;height:150px;margin:0 6px;flex:none}
.bars svg{display:block;width:100%;height:100%}
main{flex:1;padding:34px 60px 0}
h1{max-width:1000px;font-weight:850;font-stretch:125%;font-size:76px;line-height:.96;letter-spacing:-.04em;word-spacing:.06em;text-wrap:balance}
p{margin-top:24px;max-width:900px;font-size:27px;line-height:1.34;letter-spacing:-.012em}
.foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:32px;height:92px;padding:0 60px;background:${GOLD};color:${INK}}
.host{display:flex;align-items:center;gap:18px;font-weight:850;font-stretch:125%;font-size:36px;letter-spacing:-.04em}
.host svg{display:block}
.notes{font-size:24px;font-weight:650}
</style></head><body>
<div class="bars">${barcodeSvg(HOST)}</div>
<main><h1>${c.headline}</h1><p>${c.body}</p></main>
<div class="foot"><span class="host">${lineMark(46)}${HOST}</span><span class="notes">${c.notes.join(", ")}</span></div>
</body></html>`;
}

/** The wordmark's letters in ink: the master's alpha channel, filled with one colour. */
function wordmarkHtml(width: number, height: number, ground: string): string {
  const master = `file://${resolve(ASSETS, "legibility-wordmark-new.png.png")}`;
  return `<!doctype html><html><head><style>
html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${ground}}
i{display:block;width:${width}px;height:${height}px;background:${INK};-webkit-mask:url("${master}") center/contain no-repeat;mask:url("${master}") center/contain no-repeat}
</style></head><body><i></i></body></html>`;
}

/**
 * The email lockup: the mark (88px) and the black wordmark (80px tall), drawn at 2x on a white
 * ground. The auth emails in supabase/templates show it at 206x56, on white, so the image edge
 * never shows.
 */
function emailLockupHtml(): string {
  const master = `file://${resolve(ASSETS, "legibility-wordmark-new.png.png")}`;
  return `<!doctype html><html><head><style>
html,body{margin:0;width:413px;height:112px;overflow:hidden;background:${PAPER}}
body{display:flex;align-items:center;gap:22px}
svg{display:block}
i{display:block;width:277px;height:80px;background:${INK};-webkit-mask:url("${master}") left center/contain no-repeat;mask:url("${master}") left center/contain no-repeat}
</style></head><body>
${lineMark(88)}<i></i>
</body></html>`;
}

function main() {
  const chrome = process.env.CHROME;
  if (!chrome || !existsSync(chrome)) {
    console.error(
      "Set CHROME to a Chromium binary, for example /opt/pw-browsers/.../headless_shell",
    );
    process.exit(1);
  }
  const work = mkdtempSync(join(tmpdir(), "brand-"));

  const shoot = (html: string, w: number, h: number, out: string, transparent: boolean) => {
    const page = join(work, `render-${w}x${h}-${Date.now()}.html`);
    writeFileSync(page, html);
    execFileSync(chrome, [
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--allow-file-access-from-files",
      "--virtual-time-budget=3000",
      ...(transparent ? ["--default-background-color=00000000"] : []),
      `--window-size=${w},${h}`,
      `--screenshot=${out}`,
      `file://${page}`,
    ]);
    return readFileSync(out);
  };

  const svgPage = (svg: string, size: number) =>
    `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`;

  // Tab icons.
  writeFileSync(resolve(PUBLIC, "favicon.svg"), markSvg("tab"));
  const tab = (size: number) =>
    shoot(svgPage(markSvg("tab"), size), size, size, join(work, `tab-${size}.png`), true);
  const p16 = tab(16);
  const p32 = tab(32);
  const p48 = tab(48);
  writeFileSync(resolve(PUBLIC, "favicon-16x16.png"), p16);
  writeFileSync(resolve(PUBLIC, "favicon-32x32.png"), p32);
  writeFileSync(resolve(PUBLIC, "favicon.png"), p32);
  writeFileSync(
    resolve(PUBLIC, "favicon.ico"),
    icoFromPngs([
      { size: 16, data: p16 },
      { size: 32, data: p32 },
      { size: 48, data: p48 },
    ]),
  );

  // Home-screen and manifest icons.
  const full = (size: number, kind: "full" | "maskable", name: string) =>
    writeFileSync(
      resolve(PUBLIC, name),
      shoot(svgPage(markSvg(kind), size), size, size, join(work, name), false),
    );
  full(180, "full", "apple-touch-icon.png");
  full(192, "full", "icon-192.png");
  full(512, "full", "icon-512.png");
  full(512, "maskable", "icon-maskable-512.png");

  // Social cards, 1200x630.
  for (const c of CARDS) {
    writeFileSync(
      resolve(PUBLIC, c.file),
      shoot(cardHtml(c), 1200, 630, join(work, c.file), false),
    );
  }

  // Email lockup, 413x112, under a new name. The earlier legibility-logo.png is left alone.
  writeFileSync(
    resolve(PUBLIC, "email/legibility-logo-black.png"),
    shoot(emailLockupHtml(), 413, 112, join(work, "email-logo.png"), false),
  );

  // The black wordmark the header and footer draw, 574x166 on a clear ground.
  writeFileSync(
    resolve(ASSETS, "legibility-wordmark-black.png"),
    shoot(wordmarkHtml(574, 166, "transparent"), 574, 166, join(work, "wordmark.png"), true),
  );
  console.log("Wrote favicon set, manifest icons, social cards, email lockup and black wordmark.");
}

// Allow four device pixels for each CSS pixel at the normal type size.
async function siteImages() {
  const assets = resolve(ROOT, "src/assets");
  for (const [original, name, width] of [
    ["legibility-icon-and-favicon.png", "icon", 256],
    ["legibility-wordmark-new.png.png", "wordmark", 574],
  ] as const) {
    const source = Bun.file(resolve(assets, original));
    const target = resolve(assets, `legibility-${name}-site.png`);
    await new Bun.Image(source).resize(width).png().write(target);
  }
}

if (import.meta.main) {
  if (process.argv.includes("--site")) await siteImages();
  else main();
}
