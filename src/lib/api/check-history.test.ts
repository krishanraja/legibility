import { describe, expect, it, vi } from "vitest";
import { historyPage } from "./check-history";
import { pageRequest, readReportPage } from "./report-page";

const example = (id = crypto.randomUUID()) => ({
  check_id: id,
  domain_checks: {
    id,
    host: "merchant.example",
    method: "jsonld",
    http_status: 200,
    checked_at: "2020-12-06T02:50:01.703+03:00",
    detail: "1 JSON-LD block",
    readable: true,
    failure_reason: null,
  },
});
const row = example();
const answer = { status: 200, data: [row], count: 1, error: null };
const stale = { status: 416, data: null, count: null, error: { code: "PGRST103" } };
type Response = Awaited<ReturnType<Parameters<typeof readReportPage>[2]>>;
const read = (page: number, ...responses: Response[]) => {
  const provider = vi.fn(async () => responses.shift()!);
  return { provider, result: readReportPage(page, historyPage, provider) };
};

describe("checked history by page", () => {
  it("accepts nonnegative integer pages without coercion or oversized offsets", () => {
    for (const page of [0, 1, 2147483647])
      expect(pageRequest.safeParse({ page }).success).toBe(true);
    for (const page of [-1, null, "0", 0.5, 2147483648])
      expect(pageRequest.safeParse({ page }).success).toBe(false);
  });
  it("normalises timestamps including offsets across a UTC day boundary", async () => {
    const { result, provider } = read(1, { ...answer, status: 206, count: 26 });
    expect(await result).toEqual({
      page: 1,
      page_size: 25,
      count: 26,
      rows: [{ ...row.domain_checks, checked_at: "2020-12-05T23:50:01.703Z" }],
    });
    expect(provider).toHaveBeenCalledWith(25, 49);
  });
  it("uses a verified empty first page and can recover one out-of-range read", async () => {
    const { result, provider } = read(3, stale, { ...answer, count: 0, data: [] });
    expect(await result).toEqual({ count: 0, page: 0, page_size: 25, rows: [] });
    expect(provider.mock.calls).toEqual([
      [75, 99],
      [0, 24],
    ]);
    const withoutCode = read(3, { status: 416, data: [], error: null, count: 28 }, answer);
    expect((await withoutCode.result).rows[0].id).toEqual(row.check_id);
    const failed = read(3, stale, stale, answer);
    await expect(failed.result).rejects.toThrow("Incomplete");
    expect(failed.provider).toHaveBeenCalledTimes(2);
  });
  it("does not retry unrelated errors or accept truncated pages and unverified counts", async () => {
    for (const [page, response] of [
      [0, stale],
      [2, { ...stale, status: 503, error: { code: "outage" } }],
      [0, { ...answer, status: 503 }],
      [0, { ...answer, error: { code: "temporary" } }],
      [1, { ...answer, status: 503, count: 26, error: { code: "temporary" } }],
      [0, { ...answer, count: null }],
      [0, { ...answer, count: -1 }],
      [0, { ...answer, count: 0.5 }],
      [0, { ...answer, count: 214 }],
      [1, { ...answer, count: 25, data: [] }],
      [0, { ...answer, data: null }],
      [0, { ...answer, count: 2, data: [row, row] }],
    ] as const) {
      const { provider, result } = read(page, response);
      await expect(result).rejects.toThrow("Incomplete");
      expect(provider).toHaveBeenCalledTimes(1);
    }
  });
  it("checks the canonical site, observed instant and measurement behind a stored verdict", () => {
    const valid = (patch: object) =>
      historyPage.safeParse([{ ...row, domain_checks: { ...row.domain_checks, ...patch } }])
        .success;
    for (const allowed of [
      { checker_version: 2 },
      { checker_version: null },
      { method: "opengraph", detail: "9 og: tags" },
      { detail: "3 JSON-LD blocks (redirected to shop.example)", http_status: null },
      {
        method: "none",
        readable: false,
        failure_reason: "timeout",
        detail: null,
        http_status: null,
      },
      {
        method: "none",
        readable: false,
        failure_reason: "no_structured_data",
        detail: "1KB of HTML, no JSON-LD, 0 og: tags",
      },
    ])
      expect(valid(allowed)).toBe(true);
    for (const unexpected of [
      { checker_version: 3 },
      { checker_version: "2" },
      { host: "member@shop.example" },
      { host: "shop.example/admin?access=code" },
      { host: "localhost" },
      { host: " SHOP.example " },
      { host: "service.internal" },
      { checked_at: new Date(Date.now() + 3600_000).toISOString() },
      { detail: "" },
      { detail: null },
      { detail: "no tags" },
      { detail: "1 JSON-LD block (redirected to shop.local)" },
      { method: "opengraph" },
      { method: "none" },
      { method: "unknown" },
      { http_status: 404 },
      { http_status: 206 },
      { http_status: undefined },
      ...["low_confidence", "not_a_product"].map((failure_reason) => ({
        readable: false,
        failure_reason,
        method: "none",
        detail: null,
        http_status: null,
      })),
      { readable: false, failure_reason: "blocked", method: "none" },
      { readable: false, failure_reason: "blocked", detail: null },
      { readable: false, failure_reason: "error", detail: "HTTP 500" },
    ])
      expect(valid(unexpected)).toBe(false);
  });
  it("keeps joined evidence, reason and observation ID together", () => {
    const failure = {
      ...row.domain_checks,
      readable: false,
      method: "none",
      failure_reason: "js_shell",
      detail: null,
    };
    expect(historyPage.safeParse([{ ...row, domain_checks: failure }]).success).toBe(true);
    for (const domain_checks of [
      null,
      [],
      { ...row.domain_checks, detail: [] },
      { ...failure, failure_reason: null },
      { ...failure, readable: true },
      { ...failure, failure_reason: "invented" },
      { ...failure, id: crypto.randomUUID() },
      { ...failure, checked_at: "yesterday" },
      { ...failure, checked_at: "2026-02-29T12:14:55Z" },
      { ...failure, host: " " },
      { ...failure, method: " " },
    ])
      expect(historyPage.safeParse([{ ...row, domain_checks }]).success).toBe(false);
  });
});
