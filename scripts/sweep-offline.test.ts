// Run the real scheduled CLI with no credentials, no curl and no live DNS or HTTP.
import { test, expect } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOT_UA } from "../src/config/product";
import cohortData from "../src/data/cohorts.json";

const count = cohortData.cohorts.flatMap((c) => c.sites).length;
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "sweep-test-"));
  const statePath = join(dir, "records.json");
  writeFileSync(statePath, JSON.stringify({ runs: [], rows: [] }));
  const trace = join(dir, "args.txt");
  return {
    stubCurl() {
      writeFileSync(
        join(dir, "curl"),
        [
          "#!/bin/sh",
          'printf "%s\\n" "$@" > "$TRACE"',
          'if [ "$SCENARIO" = refusal-disagree ]; then printf 200; else printf 403; fi',
          'if [ "$SCENARIO" = refusal-fail ]; then exit 28; fi',
        ].join("\n"),
        { mode: 0o700 },
      );
    },
    trace: () => readFileSync(trace, "utf8").trim().split("\n"),
    async run(scenario: string, ...args: string[]) {
      const proc = Bun.spawn(
        [
          process.execPath,
          "--no-env-file",
          "--preload",
          "./scripts/sweep-fixture.ts",
          "scripts/sweep.ts",
          ...args,
        ],
        {
          env: {
            PATH: dir,
            SWEEP_STATE: statePath,
            SCENARIO: scenario,
            TRACE: trace,
            ...(scenario === "refusal-proxy" ? { HTTPS_PROXY: "http://fixture.invalid" } : {}),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [code, log, body] = await Promise.all([
        proc.exited,
        new Response(proc.stderr).text(),
        new Response(proc.stdout).text(),
      ]);
      return { code, log, body };
    },
    read: () => readFileSync(statePath, "utf8"),
    [Symbol.dispose]() {
      rmSync(dir, { force: true, recursive: true });
    },
  };
}

test("a policy outage and a timeout storm leave the last clean sweep intact", async () => {
  using f = fixture();
  expect((await f.run("initial")).code).toBe(0);
  const snapshot = f.read();
  expect(JSON.parse(snapshot).rows).toHaveLength(count);
  for (const [scenario, message] of [
    ["robots", "100%"],
    ["policy-wall", "100%"],
    ["policy-over-quarter", "30%"],
    ["timeout", "100%"],
    ["over-quarter", "30%"],
  ]) {
    const { code, log } = await f.run(scenario);
    expect(code).toBe(1);
    expect(log).toContain(message);
    expect(f.read()).toBe(snapshot);
  }
  for (const scenario of ["recovered", "repeat"]) {
    expect((await f.run(scenario)).code).toBe(0);
    const { runs, rows } = JSON.parse(f.read());
    expect(runs.at(-1)).toMatchObject({ status: "ok", inserted: 0, attempted: count });
    expect(rows).toHaveLength(count);
  }
  expect(JSON.parse(f.read()).runs).toHaveLength(3);
}, 30000);

test("a site whose rules cannot be read is inconclusive, never requested, and does not hide the rest", async () => {
  // The transport exits with code 9 if a page is requested before its rules were read.
  for (const [scenario, unread] of [
    ["redirect-outage", 1],
    ["policy-quarter", 5],
  ] as const) {
    using f = fixture();
    expect((await f.run(scenario)).code).toBe(0);
    const { runs, rows } = JSON.parse(f.read());
    expect(runs.at(-1)).toMatchObject({
      status: "ok",
      attempted: count,
      failed: unread,
      blocked: 0,
    });
    const unverified = rows.filter((r: { failure_reason: string }) => r.failure_reason === "error");
    expect(unverified).toHaveLength(unread);
    // The first of the five asks for payment. It is named, and it is not paid.
    const paid = unverified.filter((r: { detail: string }) =>
      r.detail.includes("402, payment required"),
    );
    expect(paid).toHaveLength(unread === 5 ? 1 : 0);
    for (const row of unverified)
      expect(row).toMatchObject({
        readable: false,
        method: "none",
        http_status: null,
        detail: expect.stringMatching(
          /^Could not verify robots\.txt \(HTTP (?:403|503|402, payment required)\), so the page was not requested\.$/,
        ),
      });
    expect(rows).toHaveLength(count);
  }
}, 30000);

test("the redirected page must have permission, including on the same origin", async () => {
  using f = fixture();
  const snapshot = f.read();
  for (const scenario of ["redirect-denied", "redirect-cr", "denied-path", "redirect-allowed"]) {
    const { code, body } = await f.run(scenario, "--json");
    expect(code).toBe(0);
    expect(JSON.parse(body).observations[0]).toMatchObject(
      scenario === "redirect-allowed"
        ? { readable: true, method: "opengraph" }
        : { readable: false, robots_allowed: false, failure_reason: "robots_disallowed" },
    );
  }
  expect(f.read()).toBe(snapshot);
}, 30000);

test("25 percent inconclusive is the inclusive ceiling, with reversible changes and no duplicate replay", async () => {
  using f = fixture();
  for (const [scenario, expected] of [
    ["clean", count],
    ["quarter", 5],
    ["clean", 5],
    ["repeat", 0],
  ] as const) {
    expect((await f.run(scenario)).code).toBe(0);
    expect(JSON.parse(f.read()).runs.at(-1)).toMatchObject({
      status: "ok",
      inserted: expected,
      failed: scenario === "quarter" ? 5 : 0,
    });
  }
  expect(JSON.parse(f.read()).rows).toHaveLength(count + 10);
}, 30000);

test("failure after an insert, an acknowledged missing write and a truncated read cannot succeed", async () => {
  using f = fixture();
  for (const scenario of [
    "dropped-insert",
    "lost-insert-ack",
    "truncated",
    "denied",
    "network",
    "dropped-finish",
  ]) {
    const { code, log } = await f.run(scenario);
    expect(code).toBe(1);
    expect(log).not.toContain("private diagnostic text");
    const state = JSON.parse(f.read());
    expect(state.runs.at(-1).status).not.toBe("ok");
    expect(state.rows).toHaveLength(scenario === "dropped-insert" ? 0 : count);
  }
  for (const scenario of ["lost-finish-ack", "recovered", "repeat"]) {
    expect((await f.run(scenario)).code).toBe(0);
    const state = JSON.parse(f.read());
    expect(state.runs.at(-1)).toMatchObject({ status: "ok", inserted: 0, attempted: count });
    expect(state.rows).toHaveLength(count);
  }
}, 30000);

test("bad arguments and missing write configuration stop before requests", async () => {
  using f = fixture();
  const initial = f.read();
  expect((await f.run("missing-config")).code).toBe(1);
  for (const scenario of ["misrouted", "hosted-loopback"]) {
    const result = await f.run(scenario);
    expect(result.code).toBe(1);
    expect(result.log).toContain("project mismatch");
    expect(result.log).not.toContain("local-test");
    expect(f.read()).toBe(initial);
  }
  expect((await f.run("clean", "--cohort")).code).toBe(1);
  expect((await f.run("clean", "--jsno")).code).toBe(1);
  const { code, body } = await f.run("oversized", "--json", "--cohort", "retail");
  expect(code).toBe(0);
  const { observations } = JSON.parse(body);
  expect(observations).toHaveLength(cohortData.cohorts[0].sites.length);
  expect(observations[0]).toMatchObject({ readable: false, failure_reason: "error" });
  expect(f.read()).toBe(initial);
}, 30000);

test("a contradictory history page cannot add a spurious change", async () => {
  using f = fixture();
  for (const scenario of ["initial", "quarter", "recovered"])
    expect((await f.run(scenario)).code).toBe(0);
  const { rows } = JSON.parse(f.read());
  expect((await f.run("contradictory-history")).code).toBe(1);
  expect(JSON.parse(f.read()).rows).toEqual(rows);
  expect((await f.run("recovered")).code).toBe(0);
  expect(JSON.parse(f.read()).runs.at(-1)).toMatchObject({ status: "ok", inserted: 0 });
}, 30000);

test("the completion receipt must describe the run that was submitted", async () => {
  using f = fixture();
  for (const scenario of ["wrong-start", "wrong-cohort", "wrong-precision"]) {
    const { code, log } = await f.run(scenario);
    expect(code).toBe(1);
    expect(log).toContain("Sweep completion could not be verified");
    expect(JSON.parse(f.read()).rows).toHaveLength(count);
  }
}, 30000);

test("only a direct, independently confirmed refusal can mark the source blocked", async () => {
  using f = fixture();
  const initial = f.read();
  expect(JSON.parse((await f.run("refusal", "--json")).body).observations[0]).toMatchObject({
    http_status: 403,
    failure_reason: "error",
  });
  f.stubCurl();
  const target = cohortData.cohorts[0].sites[0].target;
  for (const scenario of ["refusal-proxy", "refusal-disagree", "refusal-fail", "refusal"]) {
    const { code, body } = await f.run(scenario, "--json");
    expect(code).toBe(0);
    expect(JSON.parse(body).observations[0]).toMatchObject({
      http_status: 403,
      failure_reason: scenario === "refusal" ? "blocked" : "error",
    });
    if (scenario === "refusal-proxy") expect(f.trace).toThrow();
    else
      expect(f.trace()).toEqual([
        "--disable",
        "--globoff",
        "--resolve",
        new URL(target).hostname + ":443:93.184.216.34",
        "-sS",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "--max-time",
        "20",
        "-A",
        BOT_UA,
        target,
      ]);
    expect(f.read()).toBe(initial);
  }
}, 30000);

test("a robot check, an empty page, a request for payment and a full site are named, never readable", async () => {
  using f = fixture();
  // Each of these answers carries markup that would pass if its status were not looked at.
  for (const [scenario, http_status, detail] of [
    ["robot-check", null, "the site answered 202, which is not a finished page"],
    ["empty-page", null, "it was empty"],
    ["payment-wall", 402, "HTTP 402: payment required. We did not pay."],
    ["busy", 429, "HTTP 429"],
  ] as const) {
    const { code, body } = await f.run(scenario, "--json");
    expect(code).toBe(0);
    const [seen, next] = JSON.parse(body).observations;
    expect(seen).toMatchObject({
      readable: false,
      method: "none",
      failure_reason: "error",
      http_status,
    });
    expect(seen.detail).toContain(detail);
    expect(next.readable).toBe(true);
  }
}, 30000);

test("the sweep applies the same initial markup checks as the homepage", async () => {
  using f = fixture();
  const { code, body } = await f.run("markup", "--json");
  expect(code).toBe(0);
  const observations = JSON.parse(body).observations;
  const expected = [
    ["none", "no_structured_data", "src attribute"],
    ["none", "no_structured_data", "repeats a field"],
    ["none", "no_structured_data", "@type"],
    ["none", "error", "nested"],
    ["opengraph", null, "2 og: tags"],
    ["none", "js_shell", "characters of text"],
    ["none", "no_structured_data", "closing tag"],
    ["jsonld", null, "1 JSON-LD block"],
  ];
  for (const [i, [method, failure_reason, hint]] of expected.entries()) {
    expect(observations[i]).toMatchObject({
      method,
      failure_reason,
      readable: failure_reason === null,
    });
    expect(observations[i].detail).toContain(hint);
  }
}, 30000);

test("a new broken block on a readable page and its repair are both recorded once", async () => {
  using f = fixture();
  const changes = [
    ["initial", count],
    ["mixed-markup", 1],
    ["mixed-markup", 0],
    ["recovered", 1],
    ["repeat", 0],
  ] as const;
  let total = 0;
  for (const [source, added] of changes) {
    const { code } = await f.run(source);
    expect(code).toBe(0);
    total += added;
    const { runs, rows } = JSON.parse(f.read());
    expect(rows).toHaveLength(total);
    expect(runs.at(-1)).toMatchObject({ status: "ok", succeeded: count, inserted: added });
    const first = cohortData.cohorts[0].sites[0].target;
    const same = rows.filter((r: { target: string }) => r.target === first);
    expect(same.at(-1)).toMatchObject({ method: "jsonld", readable: true, failure_reason: null });
    expect(same.at(-1).detail.includes("invalid JSON")).toBe(source === "mixed-markup");
  }
}, 30000);
