/**
 * Outcome C: sweep the fixed cohort and record, per site, whether a machine can read it
 * and if not, why not.
 *
 * Two rules from the brief are load-bearing here and are implemented structurally rather
 * than by care:
 *
 *   Robots is obeyed. A site that disallows us is recorded as a data point and is never
 *   fetched. readPermittedPage also checks the destination before following a redirect.
 *
 *   Spend is capped structurally. There is an item cap and a cost ceiling, both checked
 *   inside the loop, so a runaway sweep is impossible rather than unlikely.
 *
 * What this measures, precisely, because the published number has to say how it was made:
 * we request the site's own homepage with an identifying user agent and classify
 * the initial HTML. This sweep never runs scripts, pays or goes round a refusal.
 *
 * Usage:
 *   bun scripts/sweep.ts --json            classify and print, write nothing
 *   bun scripts/sweep.ts                   classify and write to Supabase
 *   bun scripts/sweep.ts --cohort retail   one cohort only
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { z } from "zod";
import cohortData from "../src/data/cohorts.json";
// One implementation of the verdict, shared with the public checker at /api/check. Two
// copies would drift, and the first public disagreement would end the index's credibility.
import { classify, type HomepageReason } from "../src/lib/api/readability";
import {
  IncompletePageError,
  readPermittedPage,
  RobotsDisallowedError,
  RobotsUnavailableError,
} from "../src/lib/api/permitted-page";
import { MAX_INCONCLUSIVE_RATE, sweepState } from "../src/lib/api/index-freshness";
import { nextObservation, type StoredObservation } from "../src/lib/api/observation-series";
import { BOT_UA } from "../src/config/product";

/** Identifies the crawler and points at a page explaining it. Never disguised. */
// Declared identity, from src/config/product.ts, so the sweep and the public checker
// cannot identify themselves differently to the same site.
const USER_AGENT = BOT_UA;

/** Structural spend guards. Checked inside the loop, not asserted afterwards. */
const ITEM_CAP = 250;
const COST_CAP_USD = 5.0;

/** A plain GET costs nothing but bandwidth. Kept explicit so the cap means something. */
const COST_PER_FETCH_USD = 0;

const FETCH_TIMEOUT_MS = 15_000;

type Observation = {
  cohort: string;
  domain: string;
  target: string;
  method: string;
  readable: boolean;
  failure_reason: HomepageReason | null;
  http_status: number | null;
  confidence: number | null;
  robots_allowed: boolean;
  cost_usd: number;
  envelope_hash: string;
  detail: string;
};

/**
 * Recording, over PostgREST with the service role.
 *
 * Deliberately the same shape as sync-calibration.ts and sync-plans.ts rather than a
 * Supabase client: the CLI only needs JSON over HTTP, and
 * keeping the three scripts identical means one idiom to learn.
 *
 * `--json` prints the readings and records nothing, which is what every exploratory
 * run should use, and is what proved this sweep's egress was sound before a single row was
 * ever written about a named company.
 */
const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function dbHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SUPABASE_SERVICE_ROLE_KEY!,
    authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY!}`,
    "content-type": "application/json",
    ...extra,
  };
}

async function db(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: dbHeaders(init.headers),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "error",
    ...(PROXY ? { proxy: PROXY } : {}),
  } as RequestInit).catch(() => null);
  if (!res?.ok) {
    // Public workflow logs must not echo an upstream diagnostic, query or credential.
    await res?.body?.cancel().catch(() => {});
    const reason = res ? `HTTP ${res.status}` : "no response";
    throw new Error(`${init.method ?? "GET"} ${path.split("?")[0]} failed: ${reason}`);
  }
  return res;
}

async function records<T>(res: Response): Promise<T[]> {
  const body = await res.json().catch(() => null);
  if (!Array.isArray(body)) throw new Error("Incomplete database response.");
  return body;
}

// Even a successful response can be a partial page. The history query needs
// at most two rows, but must not treat a truncated response as no history.
async function readRows<T>(path: string, limit = Infinity): Promise<T[]> {
  const res = await db(path, { headers: { prefer: "count=exact" } });
  const range = res.headers.get("content-range");
  const total = Number(range?.match(/\/(\d+)$/)?.[1]);
  const size = Math.min(total, limit);
  const rows = await records<T>(res);
  if (
    !Number.isSafeInteger(total) ||
    (res.status !== 200 && !(res.status === 206 && total > limit)) ||
    range !== (size ? "0-" + (size - 1) : "*") + "/" + total ||
    rows.length !== size
  )
    throw new Error(`Incomplete ${path.split("?")[0]} readback.`);
  return rows;
}

/**
 * Egress proxy, when the environment mandates one.
 *
 * Left unset in CI and in production, where this is direct. It exists because bun's fetch
 * does not read HTTPS_PROXY on its own, and in a sandbox that requires the proxy every
 * request fails at the socket. That failure mode is genuinely dangerous for this script:
 * an unreachable network classifies all twenty sites as unreadable and produces a
 * confident, catastrophic 100% that is purely an artefact of where it ran.
 */
const PROXY = process.env.HTTPS_PROXY ?? process.env.https_proxy ?? undefined;

/**
 * Second opinion on an alleged refusal, over a deliberately different client.
 *
 * curl differs from a JavaScript runtime's fetch in TLS fingerprint, header order and
 * HTTP version, which is exactly why it is the right cross-check: if both independent
 * paths are refused, the site is refusing machines rather than refusing one library.
 * Returns true only when the refusal reproduces.
 */
async function confirmRefusal(target: string, address: string): Promise<boolean> {
  // A forward proxy can do its own resolution. Without a direct second
  // connection to the inspected address the result stays inconclusive.
  if (
    PROXY ||
    process.env.all_proxy ||
    process.env.ALL_PROXY ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy
  )
    return false;
  const url = new URL(target);
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const peer = address.includes(":") ? "[" + address + "]" : address;
  try {
    const proc = Bun.spawn(
      [
        "curl",
        "--disable",
        "--globoff",
        "--resolve",
        url.hostname + ":" + port + ":" + peer,
        "-sS",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "--max-time",
        "20",
        "-A",
        USER_AGENT,
        target,
      ],
      { stdout: "pipe", stderr: "ignore" },
    );
    const code = parseInt((await new Response(proc.stdout).text()).trim(), 10);
    if ((await proc.exited) !== 0 || !Number.isFinite(code) || code === 0) return false; // no second opinion, so no accusation
    return code === 403 || code === 401 || code === 429;
  } catch {
    return false;
  }
}

async function observe(cohort: string, site: { domain: string; target: string }) {
  try {
    const res = await readPermittedPage(site.target, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "text/html,application/xhtml+xml" },
      ...(PROXY ? { proxy: PROXY } : {}),
    });

    // Only pay for the second opinion when the first one alleges a refusal.
    let refusalConfirmed = true;
    if (res.status === 403 || res.status === 401 || res.status === 429) {
      refusalConfirmed = await confirmRefusal(res.url, res.address);
    }

    const c = classify(res.status, res.body, refusalConfirmed);
    return {
      cohort,
      domain: site.domain,
      target: site.target,
      method: c.method,
      readable: c.readable,
      failure_reason: c.reason,
      http_status: res.status,
      confidence: null,
      robots_allowed: true,
      cost_usd: COST_PER_FETCH_USD,
      // Hash the classified content, not the raw bytes: a page with a rotating CSRF token
      // or a timestamp would otherwise produce a new hash on every sweep and defeat the
      // dedupe the whole time series depends on.
      envelope_hash: createHash("sha256")
        .update(`${res.status}|${c.method}|${c.readable}|${c.reason}|${c.detail}`)
        .digest("hex"),
      detail: c.detail,
    } satisfies Observation;
  } catch (e) {
    // We never request a page whose rules we could not read. That says nothing about the site,
    // so it is inconclusive, as on the public checker, and it counts towards the same limit as
    // a timeout. Until 2026-12-27 one such site stopped the record of all the others.
    if (e instanceof RobotsUnavailableError)
      return {
        cohort,
        domain: site.domain,
        target: site.target,
        method: "none",
        readable: false,
        failure_reason: "error" as const,
        http_status: null,
        confidence: null,
        robots_allowed: true,
        cost_usd: 0,
        envelope_hash: createHash("sha256")
          .update(`robots_unverified:${site.target}`)
          .digest("hex"),
        // Named so that a refusal, a request for payment and an outage can be told apart later.
        // It is left out of the hash: a new status on the same unread rules is not a new result.
        detail:
          "Could not verify robots.txt" +
          (e.status ? ` (HTTP ${e.status}${e.status === 402 ? ", payment required" : ""})` : "") +
          ", so the page was not requested.",
      } satisfies Observation;
    if (e instanceof RobotsDisallowedError) {
      return {
        cohort,
        domain: site.domain,
        target: site.target,
        method: "none",
        readable: false,
        failure_reason: "robots_disallowed" as const,
        http_status: null,
        confidence: null,
        robots_allowed: false,
        cost_usd: 0,
        envelope_hash: createHash("sha256")
          .update(`robots_disallowed:${site.target}`)
          .digest("hex"),
        detail: "robots.txt disallows this path for our user agent. Recorded, not fetched.",
      } satisfies Observation;
    }
    const timedOut =
      e instanceof Error &&
      (e.name === "AbortError" || e.name === "TimeoutError" || /abort/i.test(e.message));
    return {
      cohort,
      domain: site.domain,
      target: site.target,
      method: "none",
      readable: false,
      failure_reason: (timedOut ? "timeout" : "error") as HomepageReason,
      http_status: null,
      confidence: null,
      robots_allowed: true,
      cost_usd: COST_PER_FETCH_USD,
      envelope_hash: createHash("sha256")
        .update(`${timedOut ? "timeout" : "error"}:${site.target}`)
        .digest("hex"),
      detail: timedOut
        ? "The request timed out."
        : e instanceof IncompletePageError
          ? `Could not verify the complete page: ${e.message}.`
          : "Could not verify the complete page.",
    } satisfies Observation;
  }
}

// The writer submits whole milliseconds. A database receipt can include
// trailing zeros and a UTC offset, but not a different microsecond.
const stamp = z.iso.datetime({ offset: true });
function sameInstant(received: string, sent: string) {
  return (
    stamp.safeParse(received).success &&
    !/\.\d{3}\d*[1-9]/.test(received) &&
    Date.parse(received) === Date.parse(sent)
  );
}

async function main() {
  const {
    values: { json: jsonOnly, cohort: only },
  } = parseArgs({
    args: process.argv.slice(2),
    options: { json: { type: "boolean" }, cohort: { type: "string" } },
  });
  const cohorts = cohortData.cohorts.filter((c) => only === undefined || c.id === only);
  if (cohorts.length === 0) {
    console.error(`No cohort matched "${only}".`);
    process.exit(1);
  }

  if (!jsonOnly && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY))
    throw new Error("Database configuration missing. No requests made.");

  if (!jsonOnly) {
    const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
    const project = config.match(/^project_id\s*=\s*"([a-z0-9]+)"/m)?.[1];
    const local =
      !process.env.GITHUB_ACTIONS && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(SUPABASE_URL!);
    if (!local && (!project || SUPABASE_URL !== `https://${project}.supabase.co`))
      throw new Error("Database project mismatch. No requests made.");
  }

  const observations: Observation[] = [];
  let spend = 0;
  let capped = false;

  outer: for (const cohort of cohorts) {
    for (const site of cohort.sites) {
      if (observations.length >= ITEM_CAP) {
        capped = true;
        console.error(`::warning::item cap ${ITEM_CAP} reached, stopping early`);
        break outer;
      }
      if (spend >= COST_CAP_USD) {
        capped = true;
        console.error(`::warning::cost cap $${COST_CAP_USD} reached, stopping early`);
        break outer;
      }
      const o = await observe(cohort.id, site);
      spend += o.cost_usd;
      observations.push(o);
      if (!jsonOnly) {
        const verdict = o.readable ? "readable" : (o.failure_reason ?? "?");
        console.error(`  ${o.domain.padEnd(22)} ${verdict.padEnd(19)} ${o.detail}`);
      }
    }
  }

  // A sweep that returns nothing fails loudly rather than passing quietly. This is the
  // difference between "every site is fine" and "the sweep never ran", which look
  // identical in a dashboard and are opposite findings.
  if (observations.length === 0) {
    console.error("::error::sweep produced zero observations. Failing loudly.");
    process.exit(1);
  }

  // The same failure wearing a different mask. A sweep whose network is broken does not
  // return zero rows, it returns a full set of confident failures: the first run of this
  // script in a sandboxed container reported 20 of 20 sites unreadable at 100%, which was
  // entirely an artefact of egress and would have been a catastrophic thing to publish
  // about twenty named companies. Transport-level errors are ours, not the sites', so a
  // run with too many of them is not a finding and must not be recorded.
  const transportErrors = observations.filter(
    (o) => o.failure_reason === "error" || o.failure_reason === "timeout",
  ).length;
  const errorRate = transportErrors / observations.length;
  if (errorRate > MAX_INCONCLUSIVE_RATE) {
    console.error(
      `::error::${transportErrors}/${observations.length} observations are transport errors ` +
        `(${(100 * errorRate).toFixed(0)}%). That is a broken sweep, not a finding about these ` +
        `sites. Nothing recorded.`,
    );
    process.exit(1);
  }

  if (jsonOnly) {
    console.log(
      JSON.stringify({ observations, spend, capped, item_cap: ITEM_CAP, cost_cap: COST_CAP_USD }),
    );
    return;
  }

  const unreadable = observations.filter((o) => !o.readable);
  console.error(
    `\n${observations.length} observed, ${unreadable.length} unreadable ` +
      `(${((100 * unreadable.length) / observations.length).toFixed(0)}%), spend $${spend.toFixed(4)}`,
  );

  // The run row opens before the observations so a crash mid-write leaves a 'running' row
  // rather than a silent gap. A sweep that died is a different thing from a sweep that
  // never started, and the table should be able to tell them apart.
  const startedAt = new Date().toISOString();
  const start = {
    started_at: startedAt,
    cohorts: cohorts.map((c) => c.id),
    attempted: observations.length,
    cost_cap_usd: COST_CAP_USD,
    item_cap: ITEM_CAP,
    status: "running",
  };
  const runRes = await db("sweep_runs?select=id", {
    method: "POST",
    headers: { prefer: "return=representation" },
    body: JSON.stringify(start),
  });
  const opened = await records<{ id: string }>(runRes);
  if (opened.length !== 1 || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(opened[0]?.id))
    throw new Error("Could not identify one new sweep run.");
  const runId = opened[0].id;
  const openRun = `sweep_runs?id=eq.${runId}&status=eq.running`;

  // A row is written when a site differs from its own latest stored row, not from any earlier
  // one. Until 2026-12-22 a site that changed and then changed back matched an old row, the new
  // one was dropped, and the public index kept showing the state in between.
  //
  // on_conflict still names the dedupe index explicitly. Without it, resolution=ignore-duplicates
  // applies only to the primary key, which is a fresh uuid on every row and so never conflicts.
  let inserted: number;
  const blocked = observations.filter((o) => o.failure_reason === "blocked").length;
  const totals = {
    succeeded: observations.length - unreadable.length,
    failed: unreadable.length,
    blocked,
  };
  try {
    const changed = (
      await Promise.all(
        observations.map(async (o) => {
          const stored = await readRows<StoredObservation>(
            `observations?target=eq.${encodeURIComponent(o.target)}` +
              `&select=method,envelope_hash&order=observed_at.desc&limit=2`,
            2,
          );
          if (stored.some((row) => !row.method || !/^[a-f0-9]{64}$/.test(row.envelope_hash)))
            throw new Error("Invalid observation history.");
          return nextObservation(o, stored);
        }),
      )
    ).filter((o) => o !== null);
    inserted = 0;
    if (changed.length > 0) {
      const insertRes = await db("observations?on_conflict=target,method,envelope_hash&select=id", {
        method: "POST",
        headers: { prefer: "return=representation,resolution=ignore-duplicates" },
        body: JSON.stringify(changed.map((o) => ({ ...o, run_id: runId, observed_at: startedAt }))),
      });
      inserted = (await records(insertRes)).length;
    }
    if (inserted !== changed.length) {
      throw new Error(`${changed.length} sites changed but only ${inserted} rows were stored`);
    }

    // Compare what the public reader actually consumes, even on a no-op replay.
    const rows = await readRows<Observation & { observed_at: string }>(
      "domain_latest?select=domain,target,cohort,method,readable,failure_reason,observed_at,robots_allowed,http_status",
    );
    const latest = new Map(rows.map((r) => [r.target, r]));
    const fields = [
      "domain",
      "cohort",
      "method",
      "readable",
      "failure_reason",
      "robots_allowed",
      "http_status",
    ] as const;
    for (const seen of observations) {
      const saved = latest.get(seen.target);
      if (!saved || fields.some((field) => saved[field] !== seen[field]))
        throw new Error(`Stored result does not match ${seen.domain}.`);
    }
    const candidate = {
      ...start,
      ...totals,
      id: runId,
      inserted,
      status: "ok",
      finished_at: new Date().toISOString(),
    };
    if (!only && !capped && sweepState(candidate, rows, Date.now()) !== "current")
      throw new Error("The complete index could not be verified.");
  } catch (e) {
    await db(openRun, {
      method: "PATCH",
      body: JSON.stringify({
        finished_at: new Date().toISOString(),
        status: "failed",
        notes: "Recording or readback failed. Check the sweep workflow before retrying.",
      }),
    }).catch(() => {});
    throw e;
  }

  // A lost acknowledgement can mean the write committed. Re-read once by id.
  // Never retry the insert or mark an already successful run as failed.
  const finish = {
    finished_at: new Date().toISOString(),
    ...totals,
    inserted,
    cost_usd: spend,
    status: capped ? "capped" : "ok",
  };
  await db(openRun, { method: "PATCH", body: JSON.stringify(finish) }).catch(() => {
    console.error("::warning::Sweep completion unconfirmed. Checking the stored run once.");
  });
  const receipts = await readRows<
    typeof finish & { id: string; started_at: string; cohorts: string[]; attempted: number }
  >(
    `sweep_runs?id=eq.${runId}&select=id,started_at,cohorts,attempted,status,finished_at,succeeded,failed,blocked,inserted,cost_usd`,
  );
  const [receipt] = receipts;
  if (
    receipts.length !== 1 ||
    receipt.id !== runId ||
    !sameInstant(receipt.started_at, startedAt) ||
    JSON.stringify(receipt.cohorts) !== JSON.stringify(start.cohorts) ||
    receipt.attempted !== observations.length ||
    !sameInstant(receipt.finished_at, finish.finished_at) ||
    receipt.status !== "ok" ||
    receipt.status !== finish.status ||
    receipt.succeeded !== finish.succeeded ||
    receipt.failed !== finish.failed ||
    receipt.blocked !== blocked ||
    receipt.inserted !== inserted ||
    receipt.cost_usd !== spend
  )
    throw new Error("Sweep completion could not be verified. Reconcile the run before retrying.");

  console.error(
    `recorded run ${runId}: ${inserted} new observation(s) of ${observations.length} ` +
      `(${observations.length - inserted} unchanged since their last one)`,
  );
}

if (import.meta.main)
  await main().catch((error) => {
    console.error(
      "::error::Sweep failed.",
      error instanceof Error ? error.message : "Unexpected error.",
    );
    process.exitCode = 1;
  });
