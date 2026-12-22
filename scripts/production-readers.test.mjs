import { test } from "node:test";
import assert from "node:assert/strict";
import { measure, readCounts, waiting } from "./production-readers.mjs";
const ladder = "  - [2026-12-07, 24]\n  - [2026-12-14, 32]";
const state = "before\n<!-- north-star-state {} --> stale\nafter";
const time = Date.parse("2026-12-20T23:59:00Z");
const response = (count) =>
  new Response(null, { headers: { "Content-Range": count ? "0-0/" + count : "*/0" } });
test("counts external keys once per UTC week and preserves surrounding text", async () => {
  const calls = [];
  const next = await measure(
    time,
    (date) => {
      calls.push(date);
      return response(27);
    },
    state,
    ladder,
  );
  assert.deepEqual(calls, ["2026-12-14", "2026-12-07"]);
  assert.match(next, /"urgency":2/);
  assert.match(next, /^before\n.*27 against 32.*\nafter$/);
  assert.equal(next, await measure(time, () => response(27), next, ladder));
});
test("empty verified weeks can be zero", async () => {
  const next = await measure(time, () => response(0), state, ladder);
  assert.match(next, /"current":0/);
  assert.match(next, /"urgency":5/);
});
test("missing evidence never becomes zero", async () => {
  for (const r of [
    new Response(null),
    new Response(null, { status: 403 }),
    new Response(null, { headers: { "content-range": "0-0/*" } }),
  ]) {
    await assert.rejects(
      measure(time, () => r, state, ladder),
      /No exact/,
    );
  }
  await assert.rejects(
    measure(time, () => response(12), state, ""),
    /ladder/,
  );
});

/** A tiny PostgREST: applies the filters the reader sends, so the query itself is under test. */
function database(tables, log = []) {
  return async (table, params, head) => {
    log.push([table, params]);
    const like = (v) => new RegExp("^" + v.replaceAll("*", ".*") + "$");
    const test = (value, op) => {
      const [, name, arg] = op.match(/^(not\.in|is|gte|lte|gt|lt|eq|match|like)\.(.*)$/s);
      if (name === "not.in") return !arg.slice(1, -1).split(",").includes(value);
      if (name === "is") return String(value) === arg;
      if (name === "eq") return value === arg;
      if (name === "like") return like(arg).test(value ?? "");
      if (value === null || value === undefined) return false;
      if (name === "match") return new RegExp(arg).test(value);
      const [a, b] = typeof value === "number" ? [value, Number(arg)] : [value, arg];
      return { gte: a >= b, lte: a <= b, gt: a > b, lt: a < b }[name];
    };
    const rows = tables[table].filter((row) =>
      params.every(([k, v]) => {
        if (k === "or")
          return v
            .slice(1, -1)
            .split(",")
            .some((c) => test(row[c.slice(0, c.indexOf("."))], c.slice(c.indexOf(".") + 1)));
        return ["select", "order", "limit"].includes(k) || test(row[k], v);
      }),
    );
    if (head) return response(rows.length);
    const order = params.find(([k]) => k === "order")?.[1].split(".")[0];
    if (order) rows.sort((a, b) => (a[order] < b[order] ? -1 : 1));
    const limit = Number(params.find(([k]) => k === "limit")?.[1] ?? rows.length);
    return Response.json(rows.slice(0, limit));
  };
}
const counts = "before\n<!-- production-counts {} --> never read\nafter";
const row = (over) => ({
  user_id: "acct-a",
  endpoint: "/api/v1/read_product",
  product_returned: true,
  confidence: 0.9,
  calibration_version: "v1",
  cached: false,
  cost_usd: 0.004,
  created_at: "2026-12-15T10:00:00.000Z",
  ...over,
});
test("counts builders and the cached share as the database defines a trusted read", async () => {
  const cheap = { cached: true, cost_usd: 0.0002 };
  const query = database({
    internal_accounts: [{ account_id: "acct-krish" }],
    usage_events: [
      row(),
      row(cheap),
      row({ ...cheap, endpoint: "/api/mcp", user_id: "acct-b" }),
      row({ cached: true, cost_usd: 0.0005 }),
      // Last week: in the 30 days, not in this week's builders.
      row({ user_id: "acct-c", created_at: "2026-12-13T23:59:59.000Z" }),
      // None of these is an external trusted read.
      row({ ...cheap, user_id: "acct-krish" }),
      row({ ...cheap, user_id: "acct-d", confidence: 0.69 }),
      row({ ...cheap, user_id: "acct-e", product_returned: false }),
      row({ ...cheap, user_id: "acct-f", calibration_version: " " }),
      row({ ...cheap, user_id: "acct-g", endpoint: "/dashboard/quickstart" }),
      row({ ...cheap, user_id: "acct-h", created_at: "2026-11-01T00:00:00.000Z" }),
    ],
  });
  const next = await readCounts(time, query, counts);
  assert.match(next, /^before\n.*\nafter$/);
  const data = JSON.parse(next.match(/production-counts (\{.*?\})/)[1]);
  assert.deepEqual(data, {
    as_of: "2026-12-20",
    week_of: "2026-12-14",
    weekly_builders: 2,
    trusted_reads_30d: 5,
    cached_under_0_0005_30d: 2,
    cached_share_pct: 40,
  });
  assert.match(next, /40% \(2 of 5\)/);
  assert.doesNotMatch(next, /acct-/);
});
test("no trusted reads is an unmeasured share, not zero", async () => {
  const query = database({ internal_accounts: [], usage_events: [] });
  const next = await readCounts(time, query, counts);
  assert.match(next, /"cached_share_pct":null/);
  assert.match(next, /unmeasured/);
});
test("a refused read never becomes a number", async () => {
  const good = database({ internal_accounts: [], usage_events: [] });
  for (const broken of ["internal_accounts", "usage_events"]) {
    const query = (table, params, head) =>
      table === broken ? new Response(null, { status: 403 }) : good(table, params, head);
    await assert.rejects(readCounts(time, query, counts), /No /);
  }
  await assert.rejects(readCounts(time, good, "no record"), /Expected one/);
});
test("counts the takedown requests and alerts that still wait for a person", async () => {
  const tables = {
    takedown_requests: [{ status: "pending" }, { status: "resolved" }, { status: "rejected" }],
    ops_alerts: [{ delivered: false }, { delivered: false }, { delivered: true }],
  };
  assert.deepEqual(await waiting(database(tables)), { takedowns: 1, alerts: 2 });
  await assert.rejects(
    waiting(() => new Response(null, { status: 500 })),
    /No exact/,
  );
});
