import { describe, expect, it } from "vitest";
import { checkResult, savedCheck } from "./check-result";
import { classify } from "./readability";

const checked_at = "2026-05-06T12:00:00.900Z";
const now = Date.parse(checked_at);
const host = "shop.example";
const valid = {
  host,
  checked_at,
  readable: true,
  method: "jsonld",
  reason: null,
  detail: "1 JSON-LD block",
  http_status: 200,
};
const empty = {
  ...valid,
  readable: false,
  method: "none",
  reason: "error",
  detail: "The site could not be read.",
  http_status: undefined,
};
const testCheck = (override: object, input = host, clock = now) =>
  checkResult({ ...valid, ...override }, input, clock);

describe("public checker evidence", () => {
  it.each([
    [200, "<main>one</main>"],
    [200, "<div>".repeat(1025)],
    [200, "<article>" + "enough words ".repeat(80) + "</article>"],
    [200, '<script type="application/ld+json">{}</script>'],
    [200, '<script type="application/ld+json">{"@type":"Product"}</script>'.repeat(2)],
    [200, '<meta property="og:title" content="One"><meta property="og:image" content="Two">'],
    [403, ""],
    [404, ""],
    [503, ""],
  ] as const)("accepts the actual classifier for %i", (http_status, html) => {
    const issued = { ...valid, ...classify(http_status, html, false), http_status };
    expect(testCheck(issued)).toEqual(issued);
  });
  it("matches the original domain, date and observed redirect without allowing a different identity", () => {
    const redirect = {
      ...valid,
      detail: "1 JSON-LD block (redirected to www.shop.example)",
      signature: "9".repeat(64),
    };
    expect(testCheck(redirect, " HTTP://Shop.Example/a/?p=1 ", now - 900)).toEqual(redirect);
    expect(testCheck({}, "shop.example", now + 60_000)).toEqual(valid);
    for (const input of ["other.example", "localhost", "not valid"])
      expect(testCheck({}, input)).toBeNull();
    for (const clock of [NaN, now + 60_001, now - 1001])
      expect(testCheck({}, host, clock)).toBeNull();
  });
  it.each([
    { readable: false },
    { host: "www.shop.example" },
    { reason: "error" },
    { reason: "__proto__" },
    { signature: "" },
    { signature: null },
    { method: "opengraph" },
    { detail: "" },
    { detail: "    " },
    { detail: "1 JSON-LD block (redirected to 127.0.0.1)" },
    { detail: "1 JSON-LD block (redirected to shop.example)" },
    { detail: "1 JSON-LD block (redirected to mail.example/path?token=1)" },
    { detail: "0 JSON-LD blocks" },
    { detail: "1 og: tags", method: "opengraph" },
    { detail: "<script>" },
    { detail: "1 JSON-LD block\n1 JSON-LD block" },
    { extra: 1 },
    { http_status: 206 },
    { http_status: undefined },
    { checked_at: "yesterday" },
    { checked_at: "2026-02-29T00:00:00Z" },
    { ...empty, method: "jsonld" },
    { ...empty, detail: "1 JSON-LD block" },
    { ...empty, reason: null },
    { ...empty, reason: "blocked" },
    { ...empty, detail: "Oops (redirected to www.shop.example)" },
    { ...empty, http_status: 200 },
    { ...empty, http_status: 302 },
    { ...empty, http_status: 502, reason: "blocked" },
    { ...empty, http_status: 502, detail: "HTTP 404" },
  ])("refuses invalid or mismatched output %#", (changes) => expect(testCheck(changes)).toBeNull());
  it("accepts honest access failures and timeouts without a status", () => {
    for (const reason of ["robots_disallowed", "timeout", "error"]) {
      expect(testCheck({ ...empty, reason })).toEqual({ ...empty, reason });
    }
  });
  it("requires a definite save receipt and a boolean email result", () => {
    expect(savedCheck.safeParse({ ok: true, emailed: false }).success).toBe(true);
    expect(savedCheck.safeParse({ ok: true, emailed: true, replay: true }).success).toBe(true);
    for (const bad of [
      null,
      { ok: false, emailed: true },
      { ok: true },
      { ok: true, emailed: 1 },
      { ok: true, emailed: true, replay: "false" },
      { ok: true, emailed: true, error: "no" },
    ]) {
      expect(savedCheck.safeParse(bad).success).toBe(false);
    }
  });
});
