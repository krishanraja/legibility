import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const day = 86400000;
const iso = (ts) => new Date(ts).toISOString().slice(0, 10);

export async function measure(instant, fetchWeek, document, targets) {
  const today = new Date(instant);
  const monday = today.getTime() - ((today.getUTCDay() + 6) % 7) * day;
  const [week, prior] = [iso(monday), iso(monday - 7 * day)];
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
    [week, prior].map(async (date) => {
      const res = await fetchWeek(date);
      const total = res.headers.get("content-range")?.match(/^(?:0-0|\*)\/(\d+)$/)?.[1];
      if (!res.ok || !total || !Number.isSafeInteger(+total))
        throw Error("No exact weekly count available");
      return Number(total);
    }),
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (path) => readFileSync(path, "utf8");
  const project = read("supabase/config.toml").match(/^project_id\s*=\s*"([a-z0-9]+)"/m)?.[1];
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!project || base !== "https://" + project + ".supabase.co" || !key)
    throw Error("Missing or mismatched project configuration");
  const fetchWeek = (date) =>
    fetch(
      base +
        "/rest/v1/rpc/northstar_weekly_keys?_week_start=" +
        date +
        "&select=week_start&limit=1",
      {
        method: "HEAD",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          apikey: key,
          ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
          Prefer: "count=exact",
        },
      },
    );
  const next = await measure(Date.now(), fetchWeek, read("NOW.md"), read("docs/NORTH_STAR.md"));
  writeFileSync("NOW.md", next);
}
