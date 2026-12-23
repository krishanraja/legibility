import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedDatabase } from "./supabase-stub";

let db: PGlite;
beforeAll(async () => {
  db = await migratedDatabase();
}, 60_000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});

async function start(adjust = "0 seconds") {
  const { rows } = await db.query<{ id: string }>(
    `
    INSERT INTO public.sweep_runs (cohorts, cost_cap_usd, item_cap, started_at)
    VALUES ('{news}', 5, 250, now() + $1::interval) RETURNING id`,
    [adjust],
  );
  return rows[0].id;
}

const write = (id: string, method = "jsonld", offset = "0 seconds") =>
  db.query(
    `INSERT INTO public.observations
    (run_id, observed_at, cohort, domain, target, method, readable, robots_allowed, envelope_hash)
    SELECT id, started_at + $2::interval, 'news', 'news.example', 'https://news.example/',
           $3, true, true, repeat('a',64)
    FROM public.sweep_runs WHERE id=$1`,
    [id, offset, method],
  );

const close = (id: string, status = "ok") =>
  db.query(
    "UPDATE public.sweep_runs SET status = $2, finished_at=started_at + interval '1 second' WHERE id=$1",
    [id, status],
  );

async function rejected(work: () => Promise<unknown>) {
  await db.exec("SAVEPOINT guard");
  await expect(work()).rejects.toMatchObject({ code: "55000" });
  await db.exec("ROLLBACK TO guard");
}

describe("a sweep writer owns the newest run only", () => {
  it("refuses another writer inside the job deadline and accepts a clean successor on completion", async () => {
    const first = await start("-5 minutes");
    await rejected(() => start());
    await write(first);
    await close(first);
    const next = await start();
    await write(next, "opengraph");
    await close(next);
    expect((await db.query("SELECT method FROM public.domain_latest")).rows).toEqual([
      { method: "opengraph" },
    ]);
  });
  it("leaves failed history intact and accepts an immediate recovery", async () => {
    const first = await start("-2 seconds");
    await write(first);
    await close(first, "failed");
    await close(await start());
    const { rows } = await db.query("SELECT status FROM public.sweep_runs ORDER BY started_at");
    expect(rows).toEqual([{ status: "failed" }, { status: "ok" }]);
  });
  it("prevents an abandoned writer from changing a newer unchanged snapshot, even after recovery", async () => {
    const original = await start("-1 week");
    await write(original);
    await close(original);
    const lost = await start("-20 minutes");
    await rejected(() => start("-1 microsecond"));
    const next = await start();
    await rejected(() => write(lost, "opengraph"));
    await close(next);
    await rejected(() => write(lost, "opengraph"));
    await rejected(() => close(lost));
    expect((await db.query("SELECT method FROM public.domain_latest")).rows).toEqual([
      { method: "jsonld" },
    ]);
    expect(
      (await db.query("SELECT status FROM public.sweep_runs ORDER BY started_at")).rows,
    ).toEqual([{ status: "ok" }, { status: "running" }, { status: "ok" }]);
  });
  it("rejects ambiguous run times, mismatched observation times and closed-run appends", async () => {
    const first = await start("-3 seconds");
    await rejected(() => write(first, "jsonld", "1 microsecond"));
    await write(first);
    await close(first);
    for (const offset of ["-4 seconds", "-3 seconds", "-2.000001 seconds"])
      await rejected(() => start(offset));
    await rejected(() => write(first, "opengraph"));
    await rejected(() => close(first, "failed"));
    await close(await start("-2 seconds"));
    expect((await db.query("SELECT count(*)::int AS n FROM public.observations")).rows).toEqual([
      { n: 1 },
    ]);
  });
});
