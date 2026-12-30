import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const day = 86_400_000;
const iso = (ts) => new Date(ts).toISOString().slice(0, 10);
const mondayOf = (ts) => ts - (ts % day) - ((new Date(ts).getUTCDay() + 6) % 7) * day;
const north = /^<!-- north-star-state (\{.*?\}) -->.*$/gm;
const counts = /^<!-- production-counts (\{.*?\}) -->.*$/gm;

// Only messages defined here are safe for the public run log.
class ReadingError extends Error {}

export function postgrest(base, key, send = fetch) {
  // One deadline per CLI invocation, including all watchdog requests.
  const signal = AbortSignal.timeout(20_000);
  return (path, params, head = false) =>
    send(base + "/rest/v1/" + path + "?" + new URLSearchParams(params), {
      method: head ? "HEAD" : "GET",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: {
        apikey: key,
        ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
        Prefer: "count=exact",
      },
    });
}

// Every request starts at offset zero. Only an explicitly limited query
// may return fewer rows than its total. An absent count never becomes zero.
function exactCount(res, limit = Infinity) {
  const range = res.headers.get("content-range");
  const total = Number(range?.match(/\/(\d+)$/)?.[1]);
  const size = Math.min(total, limit);
  if (
    !Number.isSafeInteger(total) ||
    (res.status !== 200 && !(res.status === 206 && total > limit)) ||
    range !== (size ? "0-" + (size - 1) : "*") + "/" + total
  )
    throw new ReadingError("No exact count available");
  return total;
}

export async function records(response, limit) {
  const count = exactCount(response, limit);
  const body = await response.json();
  if (!Array.isArray(body) || body.length !== Math.min(count, limit ?? Infinity))
    throw new ReadingError("Incomplete reading");
  return body;
}

function previousRecord(document, marker, date, instant) {
  const entries = [...document.matchAll(marker)];
  if (entries.length !== 1) throw new ReadingError("Expected one record");
  const data = JSON.parse(entries[0][1]);
  if (date in data) {
    const prior = data[date];
    if (typeof prior !== "string" || !Number.isFinite(Date.parse(prior)) || iso(prior) !== prior)
      throw new ReadingError("Invalid prior reading date");
    if (prior > iso(instant)) throw new ReadingError("Refusing an older reading");
  }
  return data;
}

// Offline input is a list of account UUIDs from the operator's independent
// inventory. No key material, addresses or membership files belong in git.
export function rosterDigest(text) {
  const ids = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase());
  if (
    ids.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new ReadingError("Supply one distinct internal account UUID per line");
  return createHash("sha256").update(ids.sort().join("\n"), "utf8").digest("hex");
}

const digest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

async function snapshot(query, instant, week, prior) {
  const result = await records(
    await query("rpc/production_readings", [["_as_of", new Date(instant).toISOString()]]),
  );
  const [row] = result;
  const fields = [
    "current_keys",
    "previous_keys",
    "weekly_builders",
    "trusted_reads_30d",
    "cached_under_0_0005_30d",
  ];
  if (
    result.length !== 1 ||
    !row ||
    Object.keys(row).length !== fields.length + 4 ||
    !digest(row.internal_roster_sha256) ||
    typeof row.as_of !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3}0{0,3})?(?:Z|[+-]\d\d:\d\d)$/.test(row.as_of) ||
    Date.parse(row.as_of) !== instant ||
    // Date.parse silently advances February 30 and 24:00 to the next day.
    // Check the local date separately so valid offsets can still cross midnight.
    iso(row.as_of.slice(0, 10)) !== row.as_of.slice(0, 10) ||
    row.as_of.slice(11, 13) === "24" ||
    row.week_of !== week ||
    row.previous_week_of !== prior ||
    fields.some((field) => !Number.isSafeInteger(row[field]) || row[field] < 0) ||
    row.weekly_builders > row.current_keys ||
    (row.current_keys === 0) !== (row.weekly_builders === 0) ||
    row.current_keys + row.previous_keys > row.trusted_reads_30d ||
    row.cached_under_0_0005_30d > row.trusted_reads_30d
  )
    throw new ReadingError("Invalid production reading");
  return row;
}

/** The rung a week is measured against: the latest one that has been reached. */
function rung(ladder, week) {
  const [reached] = [...ladder]
    .filter(([date]) => date <= week)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return reached?.[1];
}

const SOURCE = "evidence_plans with status active, internal accounts left out, UTC";

/**
 * Accounts with an active, paid evidence subscription, leaving out Legibility's own accounts.
 * Only the count leaves this function. A plan that has ended or missed a payment is not counted.
 */
async function paidPlans(query) {
  const [plans, internal] = await Promise.all([
    query("evidence_plans", [
      ["select", "user_id"],
      ["status", "eq.active"],
    ]).then((res) => records(res)),
    query("internal_accounts", [["select", "account_id"]]).then((res) => records(res)),
  ]);
  const paying = plans.map((row) => row?.user_id);
  const own = internal.map((row) => row?.account_id);
  if ([...paying, ...own].some((id) => typeof id !== "string" || !id))
    throw new ReadingError("Invalid subscription reading");
  const outside = new Set(paying);
  for (const id of own) outside.delete(id);
  return outside.size;
}

/** Refresh both records together: the North Star number, then the counts the siblings read. */
export async function measure(instant, query, document, targets, expectedRoster = "") {
  const [week, prior] = [iso(mondayOf(instant)), iso(mondayOf(instant) - 7 * day)];
  const ladder = new Map();
  for (const [, date, value] of targets.matchAll(/^  - \[(\d{4}-\d\d-\d\d), (\d+)\]$/gm)) {
    if (ladder.has(date) || !Number.isSafeInteger(Number(value)))
      throw new ReadingError("Invalid weekly ladder target");
    ladder.set(date, Number(value));
  }
  const goal = rung(ladder, week),
    previousGoal = rung(ladder, prior);
  // A pre-launch target of 0 is a real target. Only a missing week is an error.
  if (goal == null || previousGoal == null) throw new ReadingError("Missing weekly ladder target");
  const state = previousRecord(document, north, "current_as_of", instant);
  previousRecord(document, counts, "as_of", instant);

  if (expectedRoster !== "" && !digest(expectedRoster))
    throw new ReadingError("Invalid internal roster setting");
  if ("internal_roster_verified" in state && typeof state.internal_roster_verified !== "boolean")
    throw new ReadingError("Invalid prior roster status");
  if (!expectedRoster && state.internal_roster_verified === true)
    throw new ReadingError("The previously checked internal roster is missing");
  const {
    internal_roster_sha256: observedRoster,
    weekly_builders: builders,
    trusted_reads_30d: trusted,
    cached_under_0_0005_30d: cached,
  } = await snapshot(query, instant, week, prior);

  if (expectedRoster && observedRoster !== expectedRoster)
    throw new ReadingError("Internal accounts and the operator list disagree");
  const current = await paidPlans(query);
  // Nothing in the database says how many plans were active last week, so the line remembers it.
  const known = state.current_source === SOURCE && Number.isSafeInteger(state.current);
  const previous = !known
    ? null
    : state.week_of === prior
      ? state.current
      : state.week_of === week
        ? (state.previous_current ?? null)
        : null;
  const ratio = goal === 0 ? 1 : current / goal;
  // An unknown week is never read as a short one.
  const previousRatio = previousGoal === 0 || previous === null ? 1 : previous / previousGoal;
  const urgency =
    ratio >= 1 ? 1 : ratio >= 0.75 ? 2 : ratio >= 0.4 ? 3 : previousRatio < 0.4 ? 5 : 4;
  // The fleet's names for the five levels, fixed on 25 December 2026. Only the name
  // people read changed. The levels, their bands and the reason below are as before.
  const label = [
    "",
    "on pace",
    "nearly there",
    "part way",
    "a long way to go",
    "needs a new route",
  ][urgency];
  // Below this week's target, say how far there is to go in the number's own unit.
  const distance = current < goal ? ", " + (goal - current) + " to go" : "";
  const reason =
    urgency === 5 ? "under 40% two weeks running" : current + " against " + goal + " this week";
  const data = {
    ...state,
    week_of: week,
    week_target: goal,
    current,
    current_as_of: iso(instant),
    current_source: SOURCE,
    previous_current: previous,
    internal_roster_verified: Boolean(expectedRoster),
    urgency,
    urgency_reason: reason,
  };
  const headline =
    "<!-- north-star-state " +
    JSON.stringify(data) +
    " --> **North Star number: U" +
    urgency +
    ", " +
    label +
    ".** Paid evidence-record subscriptions: " +
    current +
    " against " +
    goal +
    distance +
    " (accounts with an active paid plan, measured " +
    iso(instant) +
    " UTC). " +
    (expectedRoster
      ? "Internal accounts matched the operator list."
      : "Fixture exclusions rely on labels. The internal list has no independent check.");

  const share = trusted ? Math.round((1000 * cached) / trusted) / 10 : null;
  const siblings = {
    as_of: iso(instant),
    week_of: week,
    weekly_builders: builders,
    trusted_reads_30d: trusted,
    cached_under_0_0005_30d: cached,
    cached_share_pct: share,
  };
  const line =
    "<!-- production-counts " +
    JSON.stringify(siblings) +
    " --> **Read for the sibling repositories (" +
    iso(instant) +
    " UTC, labelled internal accounts left out).** Weekly builders, accounts with a trusted read this week: " +
    builders +
    ". Trusted reads with a cache hit and complete worker estimates totalling under $0.0005, last 30 days: " +
    (share === null
      ? "unmeasured, because there were no trusted reads."
      : share + "% (" + cached + " of " + trusted + ").");
  return document.replace(north, () => headline).replace(counts, () => line);
}

// Report each queue even if another failed. No private rows or upstream
// diagnostics belong in a public Actions log.
export async function waiting(query, report = () => {}, instant = Date.now()) {
  const count = async (table, ...filters) => {
    try {
      return exactCount(
        await query(table, [["select", "id"], ...filters, ["limit", "1"]], true),
        1,
      );
    } catch {
      return null;
    }
  };
  const stalled = "lt." + new Date(instant - 120_000).toISOString();
  const [takedowns, alerts, payments, freeTests] = await Promise.all([
    count("takedown_requests", ["status", "eq.pending"]),
    count("ops_alerts", ["delivered", "is.false"]),
    // Give the 30-second facilitator timeout and local receipt time to finish.
    count("x402_pending", ["started_at", stalled]),
    count("founding_runs", ["status", "eq.pending"], ["created_at", stalled]),
  ]);
  report(
    "Waiting: " +
      (takedowns ?? "unverified") +
      " takedown requests, " +
      (alerts ?? "unverified") +
      " operations alerts, " +
      (payments ?? "unverified") +
      " unresolved payments, " +
      (freeTests ?? "unverified") +
      " incomplete free tests.",
  );
  if (takedowns === null || alerts === null || payments === null || freeTests === null)
    throw new ReadingError("No exact count for a waiting queue");
  return { takedowns, alerts, payments, freeTests };
}

// A quiet alert queue cannot prove that the daily job ran. At 06:10 UTC
// the next completed day is due. Verify its row against two count-only
// requests. No event identifiers or customer details leave the database.
export async function watchDaily(instant, query) {
  if (!Number.isSafeInteger(instant)) throw new ReadingError("Invalid daily check time");
  const scheduled = (6 * 60 + 10) * 60000;
  const end = Math.floor((instant - scheduled) / day) * day;
  const date = iso(end - day);
  const fields = [
    "day",
    "computed_at",
    "total_calls",
    "trusted_reads",
    "active_accounts",
    "trust_rate",
    "error_calls",
  ];
  const rows = await records(
    await query("ops_daily", [
      ["select", fields.join(",")],
      ["day", "eq." + date],
    ]),
  );
  const [r] = rows;
  if (rows.length !== 1 || !r || r.day !== date || Object.keys(r).length !== fields.length)
    throw new ReadingError("Daily report missing or incomplete");
  const when = r.computed_at;
  if (
    typeof when !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(when) ||
    !Number.isFinite(Date.parse(when)) ||
    iso(when.slice(0, 10)) !== when.slice(0, 10) ||
    when.slice(11, 13) === "24"
  ) {
    throw new ReadingError("Invalid daily report date");
  }
  const microseconds = Number((when.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").slice(3));
  const at = Date.parse(when) * 1000 + microseconds;
  if (at < (end + scheduled) * 1000 || at > instant * 1000)
    throw new ReadingError("Daily report outside its scheduled window");
  const {
    total_calls: total,
    trusted_reads: passes,
    active_accounts: active,
    error_calls: errors,
  } = r;
  if (
    [total, passes, active, errors].some((n) => !Number.isSafeInteger(n) || n < 0) ||
    active > total ||
    (active === 0) !== (total === 0) ||
    passes > total ||
    errors > total - passes
  ) {
    throw new ReadingError("Invalid daily counts");
  }
  // Match PostgreSQL round(numeric,4), including exact half steps.
  const rate = total
    ? Number((20000n * BigInt(passes) + BigInt(total)) / (2n * BigInt(total))) / 10000
    : null;
  if (r.trust_rate !== rate) throw new ReadingError("Invalid daily trust rate");
  const count = async (billable) =>
    exactCount(
      await query(
        "usage_events",
        [
          ["select", "id"],
          ["created_at", "gte." + new Date(end - day).toISOString()],
          ["created_at", "lt." + new Date(end).toISOString()],
          ...(billable ? [["billable", "is.true"]] : []),
          ["limit", "1"],
        ],
        true,
      ),
      1,
    );
  const [calls, accepted] = await Promise.all([count(false), count(true)]);
  if (calls !== total || accepted !== passes)
    throw new ReadingError("Daily report and usage disagree");
  return date;
}

// Use the same cohort membership, evidence and eight-day limit as /readability.
// Also alert on a missed Monday while the previous check is still publishable.
export async function watchSweep(instant, query, sweepState) {
  const latest = async () => {
    const [run, previous] = await records(
      await query("sweep_runs", [
        [
          "select",
          "id,started_at,finished_at,status,cohorts,attempted,succeeded,failed,blocked,inserted",
        ],
        ["order", "started_at.desc"],
        ["limit", "2"],
      ]),
      2,
    );
    if (
      previous &&
      (Date.parse(previous.started_at) >= Date.parse(run.started_at) ||
        Date.parse(previous.finished_at) > Date.parse(run.started_at))
    )
      throw new ReadingError("Overlapping sweeps");
    return { run, previous };
  };
  const { run: before } = await latest();
  const rows = await records(
    await query("domain_latest", [
      ["select", "domain,target,cohort,method,readable,failure_reason,observed_at,robots_allowed"],
    ]),
  );
  const { run, previous } = await latest();
  if (before?.id !== run?.id || before?.finished_at !== run?.finished_at) return "unavailable";
  const state = sweepState(run, rows, instant, previous);
  if (state !== "current") return state;
  const scheduled = mondayOf(instant) + 6 * 60 * 60 * 1000;
  const due = instant >= scheduled + 20 * 60 * 1000 ? scheduled : scheduled - 7 * day;
  return Date.parse(run.finished_at) < due ? "missed" : "current";
}

/**
 * Whether the Thursday run should take a reading. The published method is one reading a week, taken
 * on Monday, so Thursday only makes up for a Monday that is missing or failed. A database we cannot
 * read throws: the job fails and says so, and nothing is swept on a guess.
 */
export async function midweekSweep(instant, query, sweepState) {
  const state = await watchSweep(instant, query, sweepState);
  return state === "current"
    ? {
        sweep: false,
        message:
          "Thursday sweep skipped: Monday's reading is complete and matches the stored results. No site was visited and nothing was written.",
      }
    : {
        sweep: true,
        message:
          "Thursday sweep needed: Monday's reading is missing or failed (" +
          state +
          "). Taking this week's reading now.",
      };
}

async function main() {
  if (process.argv.length === 3 && process.argv[2] === "--roster-digest") {
    if (process.stdin.isTTY)
      throw new ReadingError("Provide the private account list on standard input");
    console.log(rosterDigest(readFileSync(0, "utf8")));
    return;
  }
  const read = (path) => readFileSync(path, "utf8");
  const project = read("supabase/config.toml").match(/^project_id\s*=\s*"([a-z0-9]+)"/m)?.[1];
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!project || base !== "https://" + project + ".supabase.co" || !key)
    throw new ReadingError("Missing or mismatched project configuration");

  const query = postgrest(base, key);
  if (process.argv.length === 3 && process.argv[2] === "--waiting") {
    const { takedowns, alerts, payments, freeTests } = await waiting(query, console.log);
    if (takedowns || alerts || payments || freeTests) {
      console.error(
        "::error::Someone is waiting. Founder on call. Follow docs-internal/ops.md#runbooks.",
      );
      process.exitCode = 1;
    }
  } else if (process.argv.length === 3 && process.argv[2] === "--daily") {
    const date = await watchDaily(Date.now(), query);
    console.log("Verified the completed UTC day " + date + ".");
  } else if (process.argv.length === 3 && process.argv[2] === "--sweep") {
    const { sweepState } = await import("../src/lib/api/index-freshness.ts");
    const state = await watchSweep(Date.now(), query, sweepState);
    console.log("Cohort sweep: " + state);
    if (state !== "current") {
      console.error(
        "::error::Check the cohort sweep. Founder on call. Follow docs-internal/ops.md#runbooks.",
      );
      process.exitCode = 1;
    }
  } else if (process.argv.length === 3 && process.argv[2] === "--midweek") {
    const { sweepState } = await import("../src/lib/api/index-freshness.ts");
    const { sweep, message } = await midweekSweep(Date.now(), query, sweepState);
    console.log("::notice title=Thursday sweep::" + message);
    appendFileSync(process.env.GITHUB_OUTPUT, "sweep=" + sweep + "\n");
  } else if (process.argv.length === 2) {
    const document = read("NOW.md");
    const counted = await measure(
      Date.now(),
      query,
      document,
      read("docs/NORTH_STAR.md"),
      process.env.LEGIBILITY_INTERNAL_ROSTER_SHA256,
    );
    if (document !== read("NOW.md")) throw new ReadingError("Concurrent edit");
    if (counted !== document) writeFileSync("NOW.md", counted);
  } else throw new ReadingError("Unknown reader command");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main().catch((error) => {
    const reason = error instanceof ReadingError ? error.message + ". " : "";
    console.error(
      "::error::Reading unverified. " +
        reason +
        "Founder on call. Follow docs-internal/ops.md#runbooks.",
    );
    process.exitCode = 1;
  });
