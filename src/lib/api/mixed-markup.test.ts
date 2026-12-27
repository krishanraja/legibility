import { describe, expect, it } from "vitest";
import { classify } from "./readability";
import { checkResult, consistentCheck } from "./check-result";
import { observation } from "./check-history";
import { renderVerdictEmail } from "./email";
import { verdictHeadline, verdictLabel } from "./cohort";

const wrap = (body: string) => `<script type="application/ld+json">${body}</script>`;
const live = wrap('{"@type":"Organization","name":"Workshop"}');
const og =
  '<meta property="og:title" content="Workshop"><meta property="og:type" content="website">';
const invalid = wrap('{"@type":"Organization","name":"private draft",}');
const host = "shop.example";
const checked_at = "2026-05-06T12:00:00.900Z";
const stamp = Date.parse(checked_at);
const read = (html: string) => ({ ...classify(200, html), host, checked_at, http_status: 200 });

describe("A working signal can coexist with a broken block", () => {
  for (const [method, signal] of [
    ["jsonld", live],
    ["opengraph", og],
  ] as const) {
    it.each([
      [invalid, "invalid JSON"],
      [wrap('{"@type":"Organization","sku":"a","sku":"b"}'), "repeats a field name"],
      [wrap('{"name":"private draft"}'), "no usable @type"],
      [live.replace(" type=", ' src="private" type='), "src attribute"],
      [live.slice(0, -9), "no closing tag"],
    ])("preserves " + method + " and explains %s", (broken, issue) => {
      const finding = read(signal + broken);
      expect(finding).toMatchObject({ readable: true, reason: null, method });
      expect(finding.detail).toContain(" passed. ");
      expect(finding.detail).toContain(issue);
      expect(finding.detail).not.toContain("private");
      const detail = finding.detail + " (redirected to www.shop.example)";
      const result = { ...finding, detail };
      expect(checkResult(result, host, stamp)).toEqual(result);
      const { reason, ...record } = result;
      expect(
        observation.safeParse({ ...record, id: crypto.randomUUID(), failure_reason: reason })
          .success,
      ).toBe(true);
      expect(verdictHeadline(true, null, host, detail)).toContain("part of them is broken");
      expect(verdictLabel(true, null, detail)).toBe("Details found, but part is broken");
      const mail = renderVerdictEmail(result, "https://legibility.example");
      expect(mail.subject).toContain("part of them is broken");
      expect(mail.text).toContain(detail);
      expect(mail.html).toContain(detail);
      expect(mail.text).not.toContain("/why/null");
    });
  }

  it("shows the first actionable problem once and counts valid blocks only", () => {
    const result = read(invalid + og + live + wrap("{}") + live + invalid);
    expect(result.detail).toMatch(/^2 JSON-LD blocks.*invalid JSON/);
    expect(result.detail.match(/invalid JSON/g)).toHaveLength(1);
    expect(result.detail).not.toContain("no usable @type");
    expect(verdictLabel(true, null, read(live).detail)).toBe("Details found");
    expect(verdictHeadline(true, null, host, read(og).detail)).toBe(
      "shop.example gives basic details to AI assistants and search engines.",
    );
  });

  it("still refuses to classify an access challenge as usable", () => {
    const result = read("<title>Just a moment...</title>" + live + invalid + og);
    expect(result).toMatchObject({ reason: "blocked", readable: false, method: "none" });
    expect(result.detail).not.toContain("JSON-LD");
  });

  it("withholds invented warnings and mismatched claims even alongside a true count", () => {
    const report = read(live + invalid);
    const other = read(og + invalid);
    for (const change of [
      { detail: "1 JSON-LD block passed. A JSON-LD block contains extra facts." },
      { detail: report.detail + " Unverified details." },
      { detail: report.detail + "." },
      { detail: report.detail.replace("1 JSON-LD block", "0 JSON-LD blocks") },
      { detail: report.detail + " (redirected to 127.0.0.1)" },
      { detail: other.detail },
      { detail: report.detail, method: "none", reason: "no_structured_data", readable: false },
      { detail: report.detail, http_status: 503 },
    ])
      expect(checkResult({ ...report, ...change }, host, stamp)).toBeNull();
    expect(
      consistentCheck({
        ...report,
        http_status: null,
        method: "none",
        reason: "no_structured_data",
        readable: false,
      }),
    ).toBe(false);
  });

  it("retains the warning and a maximum-length redirect in a single bounded receipt", () => {
    const to = ["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(53), "example"].join(
      ".",
    );
    expect(to).toHaveLength(253);
    const finding = read(live + live.replace(" type=", ' src="/data" type='));
    const detail = finding.detail + " (redirected to " + to + ")";
    expect(detail).toContain("src attribute");
    expect(detail.length).toBeLessThan(512);
    expect(checkResult({ ...finding, detail }, host, stamp)).not.toBeNull();
  });
});
