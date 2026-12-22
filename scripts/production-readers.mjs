import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const day = 86400000;
const iso = (ts) => new Date(ts).toISOString().slice(0, 10);
const mondayOf = (ts) => ts - (ts % day) - ((new Date(ts).getUTCDay() + 6) % 7) * day;

/** The exact total from a count=exact response. A missing or partial total is never zero. */
function exactCount(res, what) {
  const total = res.headers.get("content-range")?.match(/^(?:\d+-\d+|\*)\/(\d+)$/)?.[1];
  if (!res.ok || !total || !Number.isSafeInteger(+total)) throw Error("No exact " + what);
  return Number(total);
}

export async function measure(instant, fetchWeek, document, targets) {
  const [week, prior] = [iso(mondayOf(instant)), iso(mondayOf(instant) - 7 * day)];
  const ladder = new Map(
    [...targets.matchAll(/^  - \[(\d{4}-\d\d-\d\d), (\d+)\]$/gm)].map((m) => [m[1], Number(m[2])]),
  );
  const goal = ladder.get(week),
    previousGoal = ladder.get(prior);
  if (!goal || !previousGoal) throw Error("Missing weekly ladder target");
  const marker = /^<!-- north-star-state (\{.*?\}) -->.*$/gm;
  const matches = [...document.matchAll(marker)];
  if (matches.length !== 1) throw Error("Expected one North Star record");
  const state = JSON.parse(matches[0][1]);
  if (state.current_as_of && state.current_as_of > iso(instant))
    throw Error("Refusing an older reading");
  const [current, previous] = await Promise.all(
    [week, prior].map(async (date) => exactCount(await fetchWeek(date), "weekly count available")),
  );
  const ratio = current / goal;
  const urgency =
    ratio >= 1 ? 1 : ratio >= 0.75 ? 2 : ratio >= 0.4 ? 3 : previous / previousGoal < 0.4 ? 5 : 4;
  const label = ["", "on pace", "behind", "well behind", "far behind", "stalled"][urgency];
  const reason =
    urgency === 5 ? "under 40% two weeks running" : current + " against " + goal + " this week";
  const data = {
    ...state,
    week_of: week,
    week_target: goal,
    current,
    current_as_of: iso(instant),
    current_source: "northstar_weekly_keys, external keys with trusted reads only, UTC",
    urgency,
    urgency_reason: reason,
  };
  const line =
    "<!-- north-star-state " +
    JSON.stringify(data) +
    " --> **North Star number: U" +
    urgency +
    ", " +
    label +
    ".** Production agents making trusted reads this week: " +
    current +
    " against " +
    goal +
    " (external keys, measured " +
    iso(instant) +
    " UTC).";
  return document.replace(marker, () => line);
}

// The same test as is_trusted_read() in the database, as PostgREST filters.
const TRUSTED = [
  ["or", "(endpoint.eq./api/mcp,endpoint.like./api/v1/*)"],
  ["product_returned", "is.true"],
  ["confidence", "gte.0.7"],
  ["calibration_version", "match.\\S"],
];
const CACHED_CHEAPLY = [
  ["cached", "is.true"],
  ["cost_usd", "lt.0.0005"],
];
const COUNTS = /^<!-- production-counts (\{.*?\}) -->.*$/gm;

/**
 * Two numbers that other repositories own and this database holds: the share of trusted reads
 * served from cache (legibility-worker) and weekly builders (growth-legibility). `query(table,
 * params, head)` is one PostgREST request. Internal accounts are left out of both. Only totals
 * leave this function: account ids are used in the filters and never written or printed.
 */
export async function readCounts(instant, query, document) {
  if ([...document.matchAll(COUNTS)].length !== 1) throw Error("Expected one counts record");
  const rows = async (table, params) => {
    const res = await query(table, params, false);
    if (!res.ok) throw Error("No answer from " + table);
    return res.json();
  };
  const internal = (await rows("internal_accounts", [["select", "account_id"]])).map(
    (r) => r.account_id,
  );
  const trustedSince = (from, more) => [
    ...TRUSTED,
    ...(internal.length ? [["user_id", "not.in.(" + internal.join(",") + ")"]] : []),
    ["created_at", "gte." + new Date(from).toISOString()],
    ["created_at", "lte." + new Date(instant).toISOString()],
    ...more,
  ];
  const count = async (from, more = []) =>
    exactCount(
      await query("usage_events", trustedSince(from, [["select", "id"], ...more]), true),
      "count of trusted reads",
    );

  const month = instant - 30 * day;
  const [trusted, cached] = await Promise.all([count(month), count(month, CACHED_CHEAPLY)]);

  // Builders are distinct accounts: step from one account id to the next, one row at a time.
  let builders = 0;
  for (let last = null; ; builders += 1) {
    const next = await rows(
      "usage_events",
      trustedSince(mondayOf(instant), [
        ["select", "user_id"],
        ["order", "user_id.asc"],
        ["limit", "1"],
        ...(last ? [["user_id", "gt." + last]] : []),
      ]),
    );
    if (!next.length) break;
    last = next[0].user_id;
  }

  const share = trusted ? Math.round((1000 * cached) / trusted) / 10 : null;
  const data = {
    as_of: iso(instant),
    week_of: iso(mondayOf(instant)),
    weekly_builders: builders,
    trusted_reads_30d: trusted,
    cached_under_0_0005_30d: cached,
    cached_share_pct: share,
  };
  const line =
    "<!-- production-counts " +
    JSON.stringify(data) +
    " --> **Read for the sibling repositories (" +
    iso(instant) +
    " UTC, internal accounts left out).** Weekly builders, accounts with a trusted read this week: " +
    builders +
    ". Trusted reads served from cache at under $0.0005, last 30 days: " +
    (share === null
      ? "unmeasured, because there were no trusted reads."
      : share + "% (" + cached + " of " + trusted + ").");
  return document.replace(COUNTS, () => line);
}

/**
 * What a person has to answer: takedown requests nobody has resolved, which the site promises to
 * act on within 24 hours, and operations alerts nobody has marked delivered. Counts only: the
 * run log is public.
 */
export async function waiting(query) {
  const count = async (table, filter) =>
    exactCount(await query(table, [["select", "id"], filter], true), "count from " + table);
  const [takedowns, alerts] = await Promise.all([
    count("takedown_requests", ["status", "eq.pending"]),
    count("ops_alerts", ["delivered", "is.false"]),
  ]);
  return { takedowns, alerts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (path) => readFileSync(path, "utf8");
  const project = read("supabase/config.toml").match(/^project_id\s*=\s*"([a-z0-9]+)"/m)?.[1];
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!project || base !== "https://" + project + ".supabase.co" || !key)
    throw Error("Missing or mismatched project configuration");
  const query = (table, params, head) =>
    fetch(base + "/rest/v1/" + table + "?" + new URLSearchParams(params), {
      method: head ? "HEAD" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        apikey: key,
        ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
        ...(head ? { Prefer: "count=exact" } : {}),
      },
    });
  if (process.argv[2] === "--waiting") {
    const { takedowns, alerts } = await waiting(query);
    console.log("Waiting: " + takedowns + " takedown requests, " + alerts + " operations alerts.");
    if (takedowns + alerts > 0) {
      console.log("::error::Someone is waiting. Follow docs-internal/ops.md, Incident runbooks.");
      process.exitCode = 1;
    }
  } else {
    const fetchWeek = (date) =>
      query(
        "rpc/northstar_weekly_keys",
        [
          ["_week_start", date],
          ["select", "week_start"],
          ["limit", "1"],
        ],
        true,
      );
    const now = Date.now();
    const counted = await measure(now, fetchWeek, read("NOW.md"), read("docs/NORTH_STAR.md"));
    writeFileSync("NOW.md", await readCounts(now, query, counted));
  }
}
