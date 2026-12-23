// The public index and the takedown marker, against every migration applied to a real Postgres
// (see ./supabase-stub.ts). All values are synthetic.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { nextObservation, type StoredObservation } from "@/lib/api/observation-series";
import { MIGRATIONS_DIR, migratedDatabase } from "./supabase-stub";

const MIGRATION = "20261222010000_takedown_marker_and_view_rights.sql";

let db: PGlite;

beforeAll(async () => {
  db = await migratedDatabase();
}, 60_000);

beforeEach(async () => {
  await db.exec(
    "RESET ROLE; DELETE FROM public.observations; DELETE FROM public.sweep_runs; DELETE FROM public.product_cache;",
  );
});

/** One weekly sweep of one site, stored the way scripts/sweep.ts stores it. */
async function sweep(week: number, readable: boolean) {
  const { rows: stored } = await db.query<StoredObservation>(
    `SELECT method, envelope_hash FROM public.observations
      WHERE target = 'https://news.example/' ORDER BY observed_at DESC LIMIT 2`,
  );
  const row = nextObservation(
    { method: "http", envelope_hash: readable ? "readable" : "blocked" },
    stored,
  );
  if (!row) return 0;
  const { rows: run } = await db.query<{ id: string }>(
    `INSERT INTO public.sweep_runs (cohorts, cost_cap_usd, item_cap, started_at)
     VALUES ('{news}', 5, 250, timestamptz '2026-11-02' + $1 * interval '7 days') RETURNING id`,
    [week],
  );
  const { rows } = await db.query(
    `INSERT INTO public.observations
       (run_id, observed_at, cohort, domain, target, method, readable, failure_reason,
        robots_allowed, envelope_hash)
     VALUES ($1, timestamptz '2026-11-02' + $2 * interval '7 days', 'news', 'news.example',
             'https://news.example/', $3, $4, $5, true, $6)
     ON CONFLICT (target, method, envelope_hash) DO NOTHING RETURNING id`,
    [run[0].id, week, row.method, readable, readable ? null : "blocked", row.envelope_hash],
  );
  await db.query(
    "UPDATE public.sweep_runs SET status='ok', finished_at=started_at + interval '1 second' WHERE id=$1",
    [run[0].id],
  );
  return rows.length;
}

describe("the public index", () => {
  it("shows a site as blocked again after blocked, readable, blocked", async () => {
    const added = [];
    for (const readable of [false, true, false, false]) {
      added.push(await sweep(added.length, readable));
    }
    expect(added).toEqual([1, 1, 1, 0]);
    const { rows } = await db.query("SELECT readable, failure_reason FROM public.domain_latest");
    expect(rows).toEqual([{ readable: false, failure_reason: "blocked" }]);
  });

  it("can be read by the server and not with the public key", async () => {
    await sweep(0, true);
    for (const view of ["domain_latest", "cohort_readability"]) {
      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET ROLE ${role}`);
        await expect(db.query(`SELECT * FROM public.${view}`)).rejects.toThrow(/permission denied/);
        await db.exec("RESET ROLE");
      }
      await db.exec("SET ROLE service_role");
      expect((await db.query(`SELECT * FROM public.${view}`)).rows).toHaveLength(1);
      await db.exec("RESET ROLE");
    }
    const { rows } = await db.query<{ reloptions: string[] }>(
      "SELECT reloptions FROM pg_class WHERE relname IN ('domain_latest', 'cohort_readability')",
    );
    expect(rows.map((r) => r.reloptions)).toEqual([
      ["security_invoker=true"],
      ["security_invoker=true"],
    ]);
  });
});

describe("the cache purge", () => {
  const cached = (key: string, takedown: boolean, expires: string) =>
    db.query(
      `INSERT INTO public.product_cache
         (cache_key, url, method, product, field_confidence, confidence, takedown, expires_at)
       VALUES ($1, $1, 'jsonld', '{"title":"X"}', '{"title":1}', 0.9, $2, now() + $3::interval)`,
      [key, takedown, expires],
    );

  it("reaps expired rows and keeps a taken-down one as an empty marker", async () => {
    await cached("live", false, "1 day");
    await cached("expired", false, "-1 day");
    await cached("taken-down", true, "1 day");
    await cached("taken-down-and-expired", true, "-1 day");
    const { rows: jobs } = await db.query<{ command: string }>(
      "SELECT command FROM cron.job WHERE jobname = 'legibility-cache-purge'",
    );
    expect(jobs).toHaveLength(1);
    await db.exec(jobs[0].command);
    const { rows } = await db.query(
      "SELECT cache_key, product, confidence::float, takedown FROM public.product_cache ORDER BY 1",
    );
    const marker = { product: {}, confidence: 0, takedown: true };
    expect(rows).toEqual([
      { cache_key: "live", product: { title: "X" }, confidence: 0.9, takedown: false },
      { cache_key: "taken-down", ...marker },
      { cache_key: "taken-down-and-expired", ...marker },
    ]);
  });

  it("cannot be run with the public key", async () => {
    await db.exec("SET ROLE anon");
    await expect(db.exec("SELECT public.purge_product_cache()")).rejects.toThrow(/permission/);
    await db.exec("RESET ROLE");
  });

  it("applies twice, and keeps a schedule that was tuned by hand", async () => {
    await db.exec(
      "UPDATE cron.job SET schedule = '7 * * * *' WHERE jobname = 'legibility-cache-purge'",
    );
    await db.exec(readFileSync(resolve(MIGRATIONS_DIR, MIGRATION), "utf8"));
    const { rows } = await db.query(
      "SELECT schedule, command FROM cron.job WHERE jobname = 'legibility-cache-purge'",
    );
    expect(rows).toEqual([
      { schedule: "7 * * * *", command: "select public.purge_product_cache()" },
    ]);
  });
});
