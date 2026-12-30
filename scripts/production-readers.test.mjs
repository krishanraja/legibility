import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as reader from "./production-readers.mjs";

// Check the committed UTC schedule as well as the time arithmetic below.
// Refuse an unknown schedule format until the test has been updated.
function readerTimes() {
  const file = new URL("../.github/workflows/production-readers.yml", import.meta.url);
  const lines = readFileSync(file, "utf8")
    .split("\n")
    .filter((s) => /^\s*-\s+cron:/.test(s));
  assert.equal(lines.length, 1);
  const cron = lines[0].match(/^\s*-\s+cron: "(\d+) (\d+),(\d+) \* \* \*"\s*$/);
  assert.ok(cron);
  const [minute, first, second] = cron.slice(1).map(Number);
  assert.ok(minute < 60 && second < 24 && second - first === 12);
  return [first, second].map((h) => h * 60 + minute);
}

const time = Date.parse("2026-12-20T23:59:00Z");
const ladder = "  - [2026-12-07, 24]\n  - [2026-12-14, 32]\n  - [2026-12-21, 43]";
const document = [
  "before",
  "<!-- north-star-state {} --> stale",
  "between",
  "<!-- production-counts {} --> never read",
  "after",
].join("\n");
const reading = {
  as_of: new Date(time).toISOString(),
  week_of: "2026-12-14",
  previous_week_of: "2026-12-07",
  current_keys: 3,
  previous_keys: 1,
  weekly_builders: 2,
  trusted_reads_30d: 5,
  cached_under_0_0005_30d: 2,
  internal_roster_sha256: "e".repeat(64),
};
const range = (length, count) => (length ? "0-" + (length - 1) : "*") + "/" + count;
const reply = (body, counts = range(body.length, body.length), status = 200) =>
  Response.json(body, { status, headers: { "content-range": counts } });
const people = (count, from = 0, field = "user_id") =>
  Array.from({ length: count }, (_, i) => ({ [field]: "account-" + (from + i) }));
const query =
  ({ paid = 3, internal = people(0), ...changes } = {}) =>
  async (path) =>
    path === "evidence_plans"
      ? reply(people(paid))
      : path === "internal_accounts"
        ? reply(internal)
        : reply([{ ...reading, ...changes }]);
const SOURCE = "evidence_plans with status active, internal accounts left out, UTC";
const measure = (get, doc = document, targets = ladder) => reader.measure(time, get, doc, targets);

test("three bounded exact requests refresh both records without publishing identifiers", async () => {
  let calls = 0;
  const get = reader.postgrest("https://fixture.invalid", "fixture-key", (url, init) => {
    calls++;
    const u = new URL(url);
    const table = u.pathname.replace("/rest/v1/", "");
    assert.deepEqual(
      [...u.searchParams],
      {
        "rpc/production_readings": [["_as_of", reading.as_of]],
        evidence_plans: [
          ["select", "user_id"],
          ["status", "eq.active"],
        ],
        internal_accounts: [["select", "account_id"]],
      }[table],
    );
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    const headers = new Headers(init.headers);
    assert.equal(headers.get("prefer"), "count=exact");
    assert.equal(headers.get("authorization"), "Bearer fixture-key");
    if (table === "evidence_plans") return Promise.resolve(reply(people(4)));
    // One of the four paying accounts is Legibility's own, so it is not counted.
    if (table === "internal_accounts") return Promise.resolve(reply(people(2, 3, "account_id")));
    return Promise.resolve(reply([{ ...reading, as_of: "2026-12-20T23:59:00+00:00" }]));
  });
  const next = await measure(get);
  assert.equal(calls, 3);
  assert.match(next, /^before\n.*3 against 32.*\nbetween\n.*40% \(2 of 5\).*\nafter$/);
  assert.match(next, /Paid evidence-record subscriptions: 3/);
  assert.match(next, /cache hit and complete worker estimates totalling under \$0\.0005/);
  assert.match(next, /Weekly builders, accounts with a trusted read this week: 2/);
  assert.doesNotMatch(next, /fixture-key|account-|account_id|key_id|[a-f0-9]{64}/);
  assert.match(next, /no independent check/);
  assert.match(next, /"internal_roster_verified":false/);
  assert.deepEqual(JSON.parse(next.match(/production-counts (\{.*?\})/)[1]), {
    as_of: "2026-12-20",
    week_of: "2026-12-14",
    weekly_builders: 2,
    trusted_reads_30d: 5,
    cached_under_0_0005_30d: 2,
    cached_share_pct: 40,
  });
  assert.equal(next, await measure(query(), next));
});

test("UTC midnight on Monday uses the new target in both records", async () => {
  const instant = Date.parse("2026-12-21T00:00:00Z");
  const next = await reader.measure(
    instant,
    query({
      as_of: new Date(instant).toISOString(),
      week_of: "2026-12-21",
      previous_week_of: "2026-12-14",
    }),
    document,
    ladder,
  );
  assert.match(next, /3 against 43/);
  assert.equal(next.match(/"week_of":"2026-12-21"/g)?.length, 2);
});

test("all five urgency labels and previous-week boundary retain their meaning", async () => {
  // The names are the fleet's, fixed on 25 December 2026. The bands that pick a level and
  // the reason a machine reads are unchanged, so they are pinned here beside the names.
  // One short of a band is a row of its own, so a band cannot move down unseen.
  for (const [current, previous, number, label, distance, reason] of [
    [32, 0, 1, "on pace", "", "32 against 32 this week"],
    [31, 0, 2, "nearly there", ", 1 to go", "31 against 32 this week"],
    [24, 0, 2, "nearly there", ", 8 to go", "24 against 32 this week"],
    [23, 0, 3, "part way", ", 9 to go", "23 against 32 this week"],
    [13, 0, 3, "part way", ", 19 to go", "13 against 32 this week"],
    [12, 10, 4, "a long way to go", ", 20 to go", "12 against 32 this week"],
    [12, 9, 5, "needs a new route", ", 20 to go", "under 40% two weeks running"],
  ]) {
    const next = await measure(
      query({ paid: current }),
      document.replace(
        "north-star-state {}",
        "north-star-state " +
          JSON.stringify({ week_of: "2026-12-07", current: previous, current_source: SOURCE }),
      ),
    );
    assert.ok(next.includes("North Star number: U" + number + ", " + label + "."));
    assert.ok(next.includes(": " + current + " against 32" + distance + " (accounts with"));
    const state = JSON.parse(next.match(/north-star-state (\{.*?\})/)[1]);
    assert.equal(state.urgency, number);
    assert.equal(state.urgency_reason, reason);
    assert.equal(state.current, current);
    assert.equal(state.week_target, 32);
    // No retired grade word in the sentence people read.
    const sentence = next.match(/^<!-- north-star-state .*? --> (.*)$/m)[1];
    assert.doesNotMatch(sentence, /behind|stalled|failing|recovery/i);
  }
  // Above the week's target there is nothing left to go, so no distance is printed.
  const above = await measure(query({ paid: 40 }));
  assert.ok(above.includes("U1, on pace.** Paid evidence-record"));
  assert.ok(above.includes(": 40 against 32 (accounts with"));
});

test("a complete zero reading still has an unmeasured cache share", async () => {
  const zero = await measure(
    query({
      paid: 0,
      current_keys: 0,
      previous_keys: 0,
      weekly_builders: 0,
      trusted_reads_30d: 0,
      cached_under_0_0005_30d: 0,
    }),
  );
  assert.match(zero, /"current":0/);
  // Last week was not measured in this number, so one short week is not called two.
  assert.match(zero, /"urgency":4/);
  assert.match(zero, /"cached_share_pct":null/);
  assert.match(zero, /unmeasured/);
  assert.match(await measure(query({ trusted_reads_30d: 6 })), /33.3% \(2 of 6\)/);
});

test("a week between two rungs is measured against the last rung reached", async () => {
  const sparse = "  - [2026-11-30, 1]\n  - [2027-01-11, 9]";
  assert.match(await measure(query({ paid: 1 }), document, sparse), /1 against 1 /);
  await assert.rejects(measure(query(), document, "  - [2026-12-14, 1]"), /Missing weekly/);
});

test("last week's figure is remembered, and only in this number", async () => {
  const state = (source, week_of, more = {}) =>
    document.replace(
      "north-star-state {}",
      "north-star-state " +
        JSON.stringify({ week_of, current: 2, current_source: source, ...more }),
    );
  const urgency = async (doc) =>
    JSON.parse((await measure(query({ paid: 2 }), doc)).match(/north-star-state (\{.*?\})/)[1]);
  assert.equal((await urgency(state(SOURCE, "2026-12-07"))).urgency, 5);
  assert.equal((await urgency(state("an older number", "2026-12-07"))).urgency, 4);
  assert.equal((await urgency(state(SOURCE, "2026-11-30"))).urgency, 4);
  const same = await urgency(state(SOURCE, "2026-12-14", { previous_current: 1 }));
  assert.equal(same.urgency, 5);
  assert.equal(same.previous_current, 1);
});

test("a subscription list that is refused or malformed is never read as zero", async () => {
  for (const broken of [new Response(null, { status: 404 }), reply([{ user_id: null }])]) {
    const get = async (path) => (path === "evidence_plans" ? broken : query()(path));
    await assert.rejects(measure(get));
  }
});

test("missing, truncated or repeated data stops after one request", async () => {
  for (const response of [
    new Response(null),
    new Response(null, { status: 403 }),
    new Response("{", { headers: { "content-range": "0-0/1" } }),
    reply([]),
    reply([], "0-0/1"),
    reply([reading], "0-0/0"),
    reply([reading], "0-0/*"),
    reply([reading], "8-2/1"),
    reply([reading], "0-0/2", 206),
    reply([reading, reading], "0-0/1"),
    reply([reading, reading]),
    reply([{ user_id: "duplicate" }]),
  ]) {
    let calls = 0;
    await assert.rejects(
      measure(() => {
        calls++;
        return response;
      }),
    );
    assert.equal(calls, 1);
  }
});

test("timestamps must be real calendar dates even when the parser normalises them", async () => {
  const goals = "  - [2027-02-22, 372]\n  - [2027-03-01, 457]";
  const read = (requested, as_of) =>
    reader.measure(
      Date.parse(requested),
      query({ week_of: "2027-03-01", previous_week_of: "2027-02-22", as_of }),
      document,
      goals,
    );
  await assert.rejects(read("2027-03-01T05:43:00Z", "2027-02-29T05:43:00Z"), /reading/);
  await assert.rejects(read("2027-03-02T05:43:00Z", "2027-02-30T05:43:00Z"), /reading/);
  await assert.rejects(read("2027-03-02T00:00:00Z", "2027-03-01T24:00:00Z"), /reading/);
  assert.match(await read("2027-03-01T00:00:00Z", "2027-02-28T18:00:00-06:00"), /3 against 457/);
});

test("inconsistent dates, counts or row shapes cannot be published", async () => {
  for (const invalid of [
    { week_of: "2026-12-21" },
    { previous_week_of: "2026-11-30" },
    { as_of: "2026-12-20T23:59:00.000001Z" },
    { as_of: "2026-12-20T23:58:59Z" },
    { as_of: null },
    { current_keys: "3" },
    { previous_keys: undefined },
    { weekly_builders: null },
    { weekly_builders: 0 },
    { weekly_builders: 4 },
    { previous_keys: 3 },
    { trusted_reads_30d: 1 },
    { cached_under_0_0005_30d: 6 },
    { cached_under_0_0005_30d: -1 },
    { previous_keys: 0.1 },
    { trusted_reads_30d: Number.MAX_SAFE_INTEGER + 1 },
    { account_id: "unexpected" },
  ])
    await assert.rejects(measure(query(invalid)), /reading/);
});

test("a pre-launch target of zero is a real weekly target", async () => {
  const zero = "  - [2026-12-07, 0]\n  - [2026-12-14, 0]";
  const next = await measure(
    query({ current_keys: 0, previous_keys: 0, weekly_builders: 0 }),
    document,
    zero,
  );
  assert.match(next, /"week_target":0/);
  assert.match(next, /"urgency":1/);
});

test("missing or ambiguous targets and stale or duplicated markers leave the previous record alone", async () => {
  for (const targets of ["", "  - [2026-12-14, 32]", ladder + "\n  - [2026-12-14, 99]"])
    await assert.rejects(measure(query(), document, targets), /ladder/);
  for (const doc of [
    "",
    document + "\n" + document,
    document.replace("production-counts", "missing"),
    document.replace("north-star-state {}", 'north-star-state {"current_as_of":"2026-12-21"}'),
    document.replace("production-counts {}", 'production-counts {"as_of":"2026-12-21"}'),
    document.replace("production-counts {}", 'production-counts {"as_of":"2026-02-30"}'),
  ])
    await assert.rejects(measure(query(), doc));
});

test("a failed count cannot suppress the other queue or expose diagnostics", async () => {
  const calls = [];
  const get = reader.postgrest("https://fixture.invalid", "sb_secret_fixture", (url, init) => {
    const u = new URL(url);
    assert.equal(init.method, "HEAD");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    assert.equal(u.searchParams.get("select"), "id");
    assert.equal(u.searchParams.get("limit"), "1");
    calls.push(u.pathname);
    if (u.pathname.endsWith("takedown_requests")) {
      assert.equal(u.searchParams.get("status"), "eq.pending");
      return new Response(null, { headers: { "content-range": "0-0/1" } });
    }
    if (u.pathname.endsWith("x402_pending")) {
      assert.match(u.searchParams.get("started_at"), /^lt\./);
      return new Response(null, { status: 206, headers: { "content-range": "0-0/3" } });
    }
    if (u.pathname.endsWith("founding_runs")) {
      assert.equal(u.searchParams.get("status"), "eq.pending");
      assert.match(u.searchParams.get("created_at"), /^lt\./);
      return new Response(null, { status: 206, headers: { "content-range": "0-0/4" } });
    }
    assert.equal(u.searchParams.get("delivered"), "is.false");
    return new Response(null, { status: 206, headers: { "content-range": "0-0/2" } });
  });
  assert.deepEqual(await reader.waiting(get), {
    takedowns: 1,
    alerts: 2,
    payments: 3,
    freeTests: 4,
  });
  assert.equal(calls.length, 4);
  for (const failure of ["takedown_requests", "ops_alerts", "x402_pending", "founding_runs"]) {
    const logs = [];
    await assert.rejects(
      reader.waiting(
        (table, params, head) => {
          if (table === failure) throw Error("private diagnostic text");
          return get(table, params, head);
        },
        (line) => logs.push(line),
      ),
      /No exact/,
    );
    assert.match(logs.join(" "), failure === "ops_alerts" ? /1 takedown/ : /2 operations/);
    assert.match(logs.join(" "), /unverified/);
    assert.doesNotMatch(logs.join(" "), /private diagnostic text/);
  }
});

test("waiting accepts exact empty queues and rejects invalid ranges", async () => {
  const head = (value) => () => new Response(null, { headers: { "content-range": value } });
  assert.deepEqual(await reader.waiting(head("*/0")), {
    takedowns: 0,
    alerts: 0,
    payments: 0,
    freeTests: 0,
  });
  for (const invalid of ["8-2/1", "0-0/0", "0-0/*", "*/1", "0-1/1", "0-0/9007199254740992"])
    await assert.rejects(reader.waiting(head(invalid)), /No exact/);
});

test("the watchdog verifies a stable sweep and catches a missed Monday before it ages out", async () => {
  const previous = {
    id: "fixture",
    started_at: "2026-12-14T06:01:00Z",
    finished_at: "2026-12-14T06:02:00Z",
  };
  const rows = [{ domain: "example.invalid" }];
  const run = async (instant, replies, status = "current") => {
    let n = 0;
    const result = await reader.watchSweep(
      instant,
      (table) => {
        assert.equal(table, ["sweep_runs", "domain_latest", "sweep_runs"][n]);
        return replies[n++]();
      },
      (run, domains, now, predecessor) => {
        assert.deepEqual(run, previous);
        assert.deepEqual(domains, rows);
        assert.equal(now, instant);
        assert.deepEqual(predecessor, replies[2] === history ? older : undefined);
        return status;
      },
    );
    assert.equal(n, 3);
    return result;
  };
  const ok = () => reply([previous]);
  const current = [ok, () => reply(rows), ok];
  const older = {
    id: "older",
    started_at: "2026-12-14T06:00:00Z",
    finished_at: previous.started_at,
  };
  const history = () => reply([previous, older], "0-1/3", 206);
  assert.equal(await run(time, [history, () => reply(rows), history]), "current");
  for (const overlap of [
    { started_at: previous.started_at },
    { finished_at: "2026-12-14T06:01:00.001Z" },
  ]) {
    await assert.rejects(
      run(time, [() => reply([previous, { ...older, ...overlap }])]),
      /Overlapping sweeps/,
    );
  }
  assert.equal(await run(time, current), "current");
  assert.equal(await run(time, current, "stale"), "stale");
  assert.equal(await run(time, current, "unavailable"), "unavailable");
  for (const at of [
    "2026-12-20T23:59:59.999Z",
    "2026-12-21T00:00:00Z",
    "2026-12-21T05:43:00Z",
    "2026-12-21T06:19:59.999Z",
  ])
    assert.equal(await run(Date.parse(at), current), "current");
  assert.equal(await run(Date.parse("2026-12-21T06:20:00Z"), current), "missed");
  for (const minutes of readerTimes()) {
    const scheduled = Date.parse("2026-12-21T00:00:00Z") + minutes * 60000;
    assert.equal(await run(scheduled, current), "missed");
  }
  assert.equal(
    await run(time, [ok, () => reply(rows), () => reply([{ ...previous, id: "new" }])]),
    "unavailable",
  );
  await assert.rejects(run(time, [ok, () => reply(rows, "0-0/2", 206), ok]));
});

test("Thursday sweeps only when Monday's reading is missing or failed", async () => {
  const monday = {
    id: "monday",
    started_at: "2026-12-21T14:50:00Z",
    finished_at: "2026-12-21T14:52:00Z",
  };
  const thursday = Date.parse("2026-12-24T06:05:00Z");
  const decide = (run, state) =>
    reader.midweekSweep(
      thursday,
      (table) => reply(table === "sweep_runs" ? [run] : [{ domain: "example.invalid" }]),
      () => state,
    );
  const good = await decide(monday, "current");
  assert.equal(good.sweep, false);
  assert.match(good.message, /skipped.*Monday's reading is complete.*No site was visited/);
  // Failed, contradictory or out of date.
  for (const state of ["unavailable", "stale", "empty"]) {
    const { sweep, message } = await decide(monday, state);
    assert.equal(sweep, true);
    assert.ok(message.includes("needed") && message.includes("(" + state + ")"));
  }
  // Missing: the newest complete run is last week's.
  const lastWeek = {
    ...monday,
    started_at: "2026-12-14T14:50:00Z",
    finished_at: "2026-12-14T14:52:00Z",
  };
  const missed = await decide(lastWeek, "current");
  assert.equal(missed.sweep, true);
  assert.match(missed.message, /\(missed\)/);
  // A database that does not answer decides nothing.
  await assert.rejects(
    reader.midweekSweep(
      thursday,
      async () => new Response("", { status: 503 }),
      () => "current",
    ),
  );
});

test("the sweep workflow asks that question on Thursday only, and only its no stops the sweep", () => {
  const file = new URL("../.github/workflows/sweep.yml", import.meta.url);
  const text = readFileSync(file, "utf8");
  assert.deepEqual(text.match(/^    - cron: .*$/gm), [
    '    - cron: "0 6 * * 1"',
    '    - cron: "0 6 * * 4"',
  ]);
  const steps = text.split(/\n(?=      - )/);
  const ask = steps.findIndex((s) => s.includes("--midweek"));
  const sweep = steps.findIndex((s) => s.includes("run: bun run sweep"));
  assert.ok(ask > 0 && ask < sweep);
  assert.match(steps[ask], /^        id: midweek$/m);
  assert.match(steps[ask], /^        if: github\.event\.schedule == '0 6 \* \* 4'$/m);
  assert.match(steps[sweep], /^        if: steps\.midweek\.outputs\.sweep != 'false'$/m);
  assert.ok(!text.includes("continue-on-error"));
});

test("show only dispatches awaiting confirmation for over two minutes", async () => {
  const counts = await reader.waiting(
    async (table, params) => {
      if (table === "founding_runs") {
        assert.deepEqual(params.slice(1), [
          ["status", "eq.pending"],
          ["created_at", "lt.2026-12-22T11:58:00.000Z"],
          ["limit", "1"],
        ]);
        return new Response(null, { status: 206, headers: { "content-range": "0-0/2" } });
      }
      if (table === "x402_pending") {
        assert.deepEqual(params[1], ["started_at", "lt.2026-12-22T11:58:00.000Z"]);
        return new Response(null, { headers: { "content-range": "0-0/1" } });
      }
      return new Response(null, { headers: { "content-range": "*/0" } });
    },
    () => {},
    Date.parse("2026-12-22T12:00:00Z"),
  );
  assert.deepEqual(counts, { takedowns: 0, alerts: 0, payments: 1, freeTests: 2 });
});

const due = Date.parse("2026-12-21T06:10:00.000Z");
const daily = {
  day: "2026-12-20",
  computed_at: "2026-12-21T06:10:00.000Z",
  total_calls: 2000,
  trusted_reads: 1001,
  active_accounts: 12,
  error_calls: 2,
  trust_rate: 0.5005,
};
const head = (n) =>
  new Response(null, {
    status: n > 1 ? 206 : 200,
    headers: { "content-range": range(Math.min(n, 1), n) },
  });
const report =
  (row = daily, counts = [row.total_calls, row.trusted_reads]) =>
  (path, params, onlyHead) => {
    if (path === "ops_daily") {
      assert.equal(onlyHead, undefined);
      assert.deepEqual(params[1], ["day", "eq." + row.day]);
      return reply([row]);
    }
    assert.equal(path, "usage_events");
    assert.equal(onlyHead, true);
    const filters = new URLSearchParams(params);
    assert.equal(filters.get("limit"), "1");
    const end = Date.parse(row.day) + 86400000;
    assert.deepEqual(filters.getAll("created_at"), [
      "gte." + row.day + "T00:00:00.000Z",
      "lt." + new Date(end).toISOString(),
    ]);
    return head(counts[filters.get("billable") === "is.true" ? 1 : 0]);
  };
test("checks the previous UTC day at the scheduled minute, including midnight and the prior job before 06:10", async () => {
  const prior = { ...daily, day: "2026-12-19", computed_at: "2026-12-20T06:10:00Z" };
  for (const instant of [due - 1, Date.parse("2026-12-21T00:00:00Z")]) {
    assert.equal(await reader.watchDaily(instant, report(prior)), prior.day);
  }
  assert.equal(await reader.watchDaily(due, report()), daily.day);
  const later = { ...daily, computed_at: "2026-12-21T01:10:00.000001-05:00" };
  assert.equal(await reader.watchDaily(due + 1, report(later)), daily.day);
  const leap = { ...daily, day: "2028-02-29", computed_at: "2028-03-01T06:10:00Z" };
  assert.equal(await reader.watchDaily(Date.parse(leap.computed_at), report(leap)), leap.day);
});
test("both checks see yesterday's report and the first follows the Monday deadline", async () => {
  const times = readerTimes();
  // Leave the sweep its 20 minutes, then check before the next full hour.
  assert.ok(times[0] > 6 * 60 + 20 && times[0] < 7 * 60);
  for (const minutes of times) {
    const at = Date.parse("2026-12-21T00:00:00Z") + minutes * 60000;
    assert.equal(await reader.watchDaily(at, report()), daily.day);
    await assert.rejects(
      reader.watchDaily(at, async () => reply([])),
      /Daily report missing/,
    );
  }
});
test("a verified empty day has no rate and four decimal half steps round upwards", async () => {
  const empty = {
    ...daily,
    total_calls: 0,
    trusted_reads: 0,
    error_calls: 0,
    active_accounts: 0,
    trust_rate: null,
  };
  const half = { ...daily, total_calls: 32, trusted_reads: 1, trust_rate: 0.0313 };
  for (const row of [empty, half, { ...half, trusted_reads: 0, trust_rate: 0 }]) {
    assert.equal(await reader.watchDaily(due, report(row)), daily.day);
  }
  await assert.rejects(reader.watchDaily(due, report({ ...empty, trust_rate: 0 })));
  await assert.rejects(reader.watchDaily(due, report({ ...half, trust_rate: 0.0312 })));
});
test("an unavailable or contradictory rollup cannot report success", async () => {
  await assert.rejects(reader.watchDaily(NaN, report()));
  for (const response of [
    reply([]),
    reply([daily, daily]),
    reply([daily], "0-0/2", 206),
    reply([daily], "0-0/*"),
    new Response(null, { status: 503 }),
  ]) {
    await assert.rejects(reader.watchDaily(due, () => response));
  }
  for (const change of [
    { extra: 5 },
    { error_calls: -1 },
    { error_calls: 1001 },
    { trusted_reads: 2001 },
    { total_calls: 1.5 },
    { active_accounts: 0 },
    { active_accounts: 2001 },
    { trusted_reads: "1001" },
    { trust_rate: null },
    { trust_rate: 0.5004 },
  ]) {
    const paths = [];
    await assert.rejects(
      reader.watchDaily(due, (path) => {
        paths.push(path);
        return reply([{ ...daily, ...change }]);
      }),
      /Daily report missing|Invalid daily/,
    );
    assert.deepEqual(paths, ["ops_daily"]);
  }
  for (const computed_at of [
    null,
    123,
    "bad",
    "2026-12-20T24:00:00Z",
    "2026-12-21T06:09:59.999999Z",
    "2026-12-21T06:10:00.000001Z",
    "2026-12-21T06:10:00.0000001Z",
  ]) {
    await assert.rejects(reader.watchDaily(due, report({ ...daily, computed_at })));
  }
  await assert.rejects(
    reader.watchDaily(
      Date.parse("2026-03-02T06:10:00Z"),
      report({ ...daily, day: "2026-03-01", computed_at: "2026-02-30T06:10:00Z" }),
    ),
  );
});
test("an independent count can catch a late event, a stale gate pass or a failed source", async () => {
  for (const counts of [
    [2001, 1001],
    [2000, 1000],
  ]) {
    await assert.rejects(reader.watchDaily(due, report(daily, counts)), /disagree/);
  }
  for (const blocked of ["all", "billable"]) {
    const responses = [];
    const query = (path, params, onlyHead) => {
      if (path === "usage_events") {
        const type = new URLSearchParams(params).has("billable") ? "billable" : "all";
        responses.push(type);
        if (type === blocked) return new Response(null, { status: 503 });
      }
      return report()(path, params, onlyHead);
    };
    await assert.rejects(reader.watchDaily(due, query), /No exact count/);
    assert.deepEqual(responses, ["all", "billable"]);
  }
});

test("reconciles the independent roster without putting a fingerprint or an ID in either report", async () => {
  const a = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const b = "feedbeef-0000-4bcd-8222-111111111111";
  const confirmed = reader.rosterDigest(a + "\n" + b);
  assert.equal(
    confirmed,
    reader.rosterDigest(" " + b.toUpperCase() + "\r\n" + a.toUpperCase() + "  \r\n"),
  );
  for (const bad of [
    "",
    "   ",
    a + "\n" + a.toUpperCase(),
    "bad",
    a + "\n\n" + b,
    "user@example.test",
    a + " smoke",
  ]) {
    assert.throws(() => reader.rosterDigest(bad), /one distinct/);
  }
  const q = query({ internal_roster_sha256: confirmed });
  const verified = await reader.measure(time, q, document, ladder, confirmed);
  assert.match(verified, /matched the operator list/);
  assert.match(verified, /"internal_roster_verified":true/);
  assert.doesNotMatch(verified, /no independent check|[a-f0-9]{64}|aaaaaaaa|feedbeef/);
  assert.equal(await reader.measure(time, q, verified, ladder, confirmed), verified);
  await assert.rejects(reader.measure(time, q, verified, ladder), /previously checked/);
  const malformed = verified.replace(
    '"internal_roster_verified":true',
    '"internal_roster_verified":null',
  );
  await assert.rejects(reader.measure(time, q, malformed, ladder), /prior roster status/);
  await assert.rejects(
    reader.measure(time, q, document, ladder, reader.rosterDigest(a)),
    /disagree/,
  );
  await assert.rejects(
    reader.measure(time, q, document, ladder, reader.rosterDigest(b)),
    /disagree/,
  );
  await assert.rejects(reader.measure(time, q, document, ladder, a), /Invalid internal/);
  for (const value of [undefined, null, "wrong", "f".repeat(63), [], true]) {
    await assert.rejects(
      measure(query({ internal_roster_sha256: value })),
      /Invalid production reading/,
    );
  }
});
