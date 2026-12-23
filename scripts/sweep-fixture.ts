// Preload only in the CLI's isolated test process. DNS and HTTP never leave it.
import { readFileSync, writeFileSync } from "node:fs";
import { installSweepSources } from "./sweep-source-fixture";

const statePath = process.env.SWEEP_STATE!;
type RecordRow = Record<string, unknown>;
const state: { runs: RecordRow[]; rows: RecordRow[] } = JSON.parse(readFileSync(statePath, "utf8"));
const save = () => writeFileSync(statePath, JSON.stringify(state));
const fixture = process.env.SCENARIO;
process.env.SUPABASE_URL = "http://127.0.0.1:3511";
if (fixture !== "missing-config") process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";

function select(rows: RecordRow[], limit = rows.length) {
  const page = rows.slice(0, limit);
  const range = page.length ? `0-${page.length - 1}` : "*";
  return Response.json(page, { headers: { "content-range": `${range}/${rows.length}` } });
}

function database(u: URL, init: RequestInit) {
  const payload = () => JSON.parse(String(init.body));
  if (u.pathname.endsWith("sweep_runs")) {
    if (init.method === "POST") {
      const run = { id: crypto.randomUUID(), ...payload() };
      state.runs.push(run);
      save();
      return Response.json([run]);
    }
    const run = state.runs.find((r) => "eq." + r.id === u.searchParams.get("id"));
    if (!run) throw Error("Unknown run");
    if (init.method === "PATCH") {
      if (payload().status === "ok" && fixture === "dropped-finish") return Response.json([]);
      Object.assign(run, payload());
      save();
      if (run.status === "ok" && fixture === "lost-finish-ack")
        throw Error("Unknown write outcome");
    }
    if (fixture === "wrong-precision")
      return select([{ ...run, finished_at: String(run.finished_at).replace(/Z$/, "001Z") }]);
    if (fixture === "wrong-start") return select([{ ...run, started_at: "2000-01-01T00:00:00Z" }]);
    if (fixture === "wrong-cohort") return select([{ ...run, cohorts: ["other"] }]);
    return select([run]);
  }
  if (u.pathname.endsWith("observations")) {
    if (init.method === "POST") {
      const rows: RecordRow[] = payload().filter(
        (row: RecordRow) =>
          !state.rows.some(
            (r) =>
              r.target === row.target &&
              r.method === row.method &&
              r.envelope_hash === row.envelope_hash,
          ),
      );
      if (fixture !== "dropped-insert") state.rows.push(...rows);
      save();
      if (fixture === "lost-insert-ack") throw Error("Unknown write outcome");
      return Response.json(rows.map((_, id) => ({ id })));
    }
    if (fixture === "denied") return new Response("private diagnostic text", { status: 403 });
    if (fixture === "network") throw Error("private diagnostic text");
    const rows = state.rows
      .filter((r) => "eq." + r.target === u.searchParams.get("target"))
      .reverse();
    if (fixture === "contradictory-history" && rows.length > 1)
      return Response.json(rows.slice(0, 1), { headers: { "content-range": "*/1" } });
    return select(rows, fixture === "truncated" ? 0 : 2);
  }
  if (u.pathname.endsWith("domain_latest")) {
    const latest = new Map(state.rows.map((row) => [row.domain, row]));
    return select([...latest.values()]);
  }
  throw Error("Unexpected query");
}

await installSweepSources(database);
if (fixture === "misrouted") process.env.SUPABASE_URL = "https://another.invalid";
if (fixture === "hosted-loopback") process.env.GITHUB_ACTIONS = "true";
