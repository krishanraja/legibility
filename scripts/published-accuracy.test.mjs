// The accuracy figures are written by hand in the pages below. The front page reads them from
// src/data/calibration.json. When a new evaluation is stored, scripts/sync-calibration.ts changes
// that file and the front page follows by itself. These pages do not, so this test names each one
// that no longer states the stored run. public/llms-full.txt is generated from two of them and has
// its own check.
//
// It reads local files only. A page may quote other runs beside the stored one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const run = JSON.parse(read("src/data/calibration.json"));
const PAGES = [
  "README.md",
  "public/llms.txt",
  "src/content/answers/what-does-a-calibrated-confidence-score-mean-for-an-agent.md",
];

const day = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const figure = (value) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

// Each figure has to stand beside its name, within 60 characters either way. Found anywhere on the
// page, 63 would match the calibration version "iso-63-2026-07-05" and 1.0 another score.
const NAMES = {
  precision: /precision/i,
  "Wilson lower bound": /wilson/i,
  "calibration error": /calibration error/i,
  "test items": /\b(?:items?|examples?)\b/i,
};
const REACH = 60;

/** What the page leaves out or states differently from the stored run. */
function missing(page, stored) {
  const text = page.replaceAll(stored.calibration_version, "").replace(/\s+/g, " ");
  const states = (name, value) => {
    // A figure must stand alone: 0.83 is not stated by a page that says 0.832. 0.90 states 0.9.
    const zeros = value.includes(".") ? "0*" : "";
    const alone = new RegExp(
      `(?<![\\d.])${value.replaceAll(".", "\\.")}${zeros}(?!\\d|\\.\\d)`,
      "g",
    );
    return [...text.matchAll(alone)].some(({ index }) =>
      NAMES[name].test(text.slice(Math.max(0, index - REACH), index + value.length + REACH)),
    );
  };
  const facts = {
    precision: figure(stored.precision_at_gate),
    "Wilson lower bound": figure(stored.precision_wilson_low),
    "calibration error": figure(stored.ece),
    "test items": String(stored.n),
  };
  const out = Object.entries(facts)
    .filter(([name, value]) => !states(name, value))
    .map(([name, value]) => `${name} ${value}`);
  const date = day(stored.recorded_at);
  if (!text.includes(date)) out.push(`date ${date}`);
  // An old result has to be called one wherever its figures are quoted.
  if (stored.restored && !/\b(?:archived|restored)\b/i.test(text)) out.push('"archived"');
  return out;
}

for (const page of PAGES) {
  test(`${page} states the stored evaluation`, () => {
    assert.deepEqual(missing(read(page), run), []);
  });
}

// Made-up figures and a made-up date: no evaluation gave these.
test("a changed figure, a newer run and a lost label are all caught", () => {
  const text =
    "The archived run test-40-a of 2 March 2020 covers 40 items. Precision was 1.0 with a Wilson lower bound of 0.71. Recall on a group nobody disputes, taken over the whole of that run, was 1.0. The calibration error was 0.20.";
  const stored = {
    restored: true,
    calibration_version: "test-40-a",
    n: 40,
    precision_at_gate: 1,
    precision_wilson_low: 0.71,
    ece: 0.2,
    recorded_at: "2020-03-02",
  };
  const changed = (from, to) => missing(text.replace(from, to), stored);
  assert.deepEqual(missing(text, stored), []);
  assert.deepEqual(changed("was 1.0 with", "was 0.9 with"), ["precision 1.0"]);
  assert.deepEqual(changed("0.71", "0.81"), ["Wilson lower bound 0.71"]);
  assert.deepEqual(changed("0.20", "0.25"), ["calibration error 0.2"]);
  assert.deepEqual(changed("40 items", "90 items"), ["test items 40"]);
  assert.deepEqual(changed("2 March", "3 March"), ["date 2 March 2020"]);
  assert.deepEqual(changed("archived ", ""), ['"archived"']);
  const newer = { ...stored, precision_at_gate: 0.5, recorded_at: "2020-04-05" };
  assert.deepEqual(missing(text, newer), ["precision 0.5", "date 5 April 2020"]);
  assert.deepEqual(missing(`${text} On 5 April 2020 precision was 0.50.`, newer), []);
});
