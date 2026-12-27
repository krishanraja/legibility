/**
 * Generate public/llms-full.txt from llms.txt plus the failure-reason pages.
 *
 * llms.txt is the summary an answer engine reads to know what this product is. llms-full.txt
 * is the convention for the long form: the same claims with the reasoning attached, in one
 * fetch, so a model answering "why can an AI not read my website" has the whole taxonomy
 * rather than a headline and eight links it may not follow.
 *
 * It is generated rather than written, from the same REASON_PAGES the /why pages render, for
 * the same reason calibration.json and plans.json are generated: a second hand-maintained
 * copy of the same claims is a copy that ends up disagreeing with the first. This repo has
 * already shipped that bug once, with an FAQ that had drifted to six questions against seven
 * under a comment claiming they matched.
 *
 *   bun scripts/build-llms-full.ts          write public/llms-full.txt
 *   bun scripts/build-llms-full.ts --check  exit non-zero if the file is stale
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { REASON_PAGE_ORDER, reasonMarkdown, reasonUrl } from "../src/content/reasons";
import { WHY_HUB } from "../src/content/hubs";
import { loadAnswersFromDisk } from "../src/lib/answers-fs";
import { answerToText, sortAnswers } from "../src/lib/answers";

const ROOT = resolve(import.meta.dir, "..");
const OUT = resolve(ROOT, "public/llms-full.txt");
const ORIGIN = "https://legibility.io";

const summary = readFileSync(resolve(ROOT, "public/llms.txt"), "utf8").trimEnd();

// Reuse the canonical copy and link to the right action for each topic.
const sections = REASON_PAGE_ORDER.map((reason) => {
  const page = reasonMarkdown(reason).trimEnd().replace(/^#/gm, "###");
  return [page.replace("### ", `### ${reason} · `), reasonUrl(reason)].join("\n\n");
}).join("\n\n");

// Every answer-hub post in full, newest first, from the same files the /answers pages render.
const answers = sortAnswers(loadAnswersFromDisk(ROOT)).map(answerToText).join("\n\n");

const body = [
  summary,
  "",
  `## ${WHY_HUB.heading}`,
  "",
  WHY_HUB.intro,
  "",
  WHY_HUB.scope,
  "",
  `Index of these pages: ${ORIGIN}/why`,
  "",
  sections,
  "",
  "## Answers, in full",
  "",
  `Each answer opens with the direct answer, then the detail and a short FAQ. Index: ${ORIGIN}/answers. Feed: ${ORIGIN}/answers/feed.xml.`,
  "",
  answers,
  "",
  "## About LegibilityBot",
  "",
  `LegibilityBot checks robots.txt on the way to a homepage. The checker and the weekly index inspect HTML before scripts run. The index can use a second client to confirm an HTTP refusal. A redirect can require another permission check. A request for robots.txt alone does not show that the page was read. See ${ORIGIN}/about/bot for crawler details and the removal process.`,
  "",
].join("\n");

const serialised = body.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";

if (process.argv.includes("--check")) {
  const current = readFileSync(OUT, "utf8");
  if (current !== serialised) {
    console.error("::error::public/llms-full.txt is stale. Run bun scripts/build-llms-full.ts");
    process.exit(1);
  }
  console.log("llms-full.txt matches its sources.");
} else {
  writeFileSync(OUT, serialised);
  console.log(`Wrote ${OUT} (${serialised.length} bytes).`);
}
