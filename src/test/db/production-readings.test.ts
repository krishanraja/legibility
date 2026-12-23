import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAccount, makeKey, migratedDatabase } from "./supabase-stub";

let db: PGlite;
const instant = "2020-11-02T12:00:00.123Z";
const expected = {
  week_of: "2020-11-02",
  previous_week_of: "2020-10-26",
  current_keys: 0,
  previous_keys: 0,
  weekly_builders: 0,
  trusted_reads_30d: 0,
  cached_under_0_0005_30d: 0,
};

beforeAll(async () => {
  db = await migratedDatabase();
}, 60_000);
afterAll(async () => db?.close());
beforeEach(async () => {
  // The local DST transition is inside this window. UTC weeks and a rolling
  // 30 x 24 hours must be independent of the session's time zone.
  await db.exec(`RESET ROLE; SET TIME ZONE 'America/New_York';
    DELETE FROM public.usage_events;
    DELETE FROM public.internal_keys;
    DELETE FROM public.internal_accounts;
    DELETE FROM public.api_keys;
    DELETE FROM auth.users;`);
});

async function reading(asOf = instant) {
  await db.exec("SET ROLE service_role");
  const { rows } = await db.query<{
    result: typeof expected & { as_of: string; internal_roster_sha256: string };
  }>("SELECT row_to_json(r) AS result FROM public.production_readings($1) r", [asOf]);
  expect(rows).toHaveLength(1);
  const { as_of, internal_roster_sha256, ...result } = rows[0].result;
  const internal = await db.query<{ id: string }>(
    "select account_id::text as id from public.internal_accounts",
  );
  const ids = internal.rows
    .map((r) => r.id)
    .sort()
    .join("\n");
  expect(internal_roster_sha256).toBe(createHash("sha256").update(ids).digest("hex"));
  expect(Date.parse(as_of)).toBe(Date.parse(asOf));
  return result;
}

async function account() {
  const user = await makeAccount(db);
  return { user, key: await makeKey(db, user) };
}

async function read(
  { user, key }: { user: string; key: string | null },
  {
    at = instant,
    endpoint = "/api/v1/read_product",
    status = 200,
    confidence = 0.7,
    product = true,
    stamp = "fixture",
    cached = false,
    cost = 0.0002,
  } = {},
) {
  await db.query(
    `INSERT INTO public.usage_events
       (user_id, api_key_id, tool, endpoint, status, confidence, product_returned,
        calibration_version, cached, cost_usd, created_at)
     VALUES ($1, $2, 'read_product', $3, $4, $5, $6, $7, $8, $9, $10)`,
    [user, key, endpoint, status, confidence, product, stamp, cached, cost, at],
  );
}

describe("the scheduled production reading", () => {
  it("returns one complete zero row only to the service role", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET ROLE " + role);
      await expect(db.query("SELECT * FROM public.production_readings(now())")).rejects.toThrow(
        /permission denied/i,
      );
    }
    expect(await reading()).toEqual(expected);
    for (const invalid of [null, "infinity", "-infinity", "9999-01-01T00:00:00Z"])
      expect(
        (await db.query("SELECT * FROM public.production_readings($1)", [invalid])).rows,
      ).toHaveLength(0);
  });

  it("reconciles distinct weekly keys, builders and the exact 30-day cache denominator", async () => {
    const a = await account();
    const b = await account();
    const c = await account();
    await read(a, { at: "2020-11-02T00:00:00Z", cached: true });
    await read(a, { at: "2020-11-02T00:00:01Z", cached: true, cost: -0.001 });
    await db.query("UPDATE public.api_keys SET revoked_at = '2020-11-02T01:00:00Z' WHERE id = $1", [
      a.key,
    ]);
    await read({ user: a.user, key: await makeKey(db, a.user) }, { cached: true, cost: 0.0005 });
    await read(b, { endpoint: "/api/mcp", confidence: 1 });
    await read(c, { at: "2020-11-01T23:59:59.999999Z" });
    await read(b, { at: "2020-10-26T00:00:00Z" });
    await read(b, { at: "2020-10-03T12:00:00.123Z", cached: true });
    await read(b, { at: "2020-10-03T12:00:00.122999Z", cached: true });

    const totals = await reading();
    expect(totals).toEqual({
      ...expected,
      current_keys: 3,
      previous_keys: 2,
      weekly_builders: 2,
      trusted_reads_30d: 7,
      cached_under_0_0005_30d: 2,
    });
    for (const [week, count] of [
      [totals.week_of, totals.current_keys],
      [totals.previous_week_of, totals.previous_keys],
    ] as const) {
      const rows = await db.query("SELECT * FROM public.northstar_weekly_keys($1)", [week]);
      expect(rows.rows).toHaveLength(count);
    }
    expect(await reading()).toEqual(totals);
  });

  it("requires evidence of every estimate before calling a comparison low cost", async () => {
    const a = await account();
    // Backfill cannot tell a lost estimate from zero. A pre-existing
    // single-item success still has its one reported cost.
    await read(a, { cached: true });
    const endpoint = "/api/v1/compare_products";
    for (const flag of [true, false, "true", null, undefined]) {
      await read(a, { endpoint, cached: true });
      await db.query(
        `update public.usage_events set meta = $1::jsonb
          where id = (select max(id) from public.usage_events where user_id = $2)`,
        [JSON.stringify({ worker_cost_complete: flag }), a.user],
      );
    }
    await read(a, { cached: true });
    await db.query(
      `update public.usage_events set meta = '{"worker_cost_complete":false}'
        where id = (select max(id) from public.usage_events where user_id = $1)`,
      [a.user],
    );
    expect(await reading()).toEqual({
      ...expected,
      current_keys: 1,
      weekly_builders: 1,
      trusted_reads_30d: 7,
      cached_under_0_0005_30d: 2,
    });
  });

  it("leaves out failed, untrusted, future, missing and wrongly owned keys", async () => {
    const a = await account();
    const b = await account();
    await read({ user: a.user, key: null });
    await read({ user: a.user, key: b.key });
    for (const invalid of [
      { endpoint: "/api/v1/not_a_tool" },
      { endpoint: "/dashboard/quickstart" },
      { status: 201 },
      { status: 503 },
      { product: false },
      { stamp: " \t" },
      { confidence: 0.69999 },
      { confidence: 1.01 },
      { at: "2020-11-02T12:00:00.123001Z" },
    ])
      await read(a, { ...invalid, cached: true });
    expect(await reading()).toEqual(expected);
  });

  it("excludes both internal accounts and a labelled key even after an ownership change", async () => {
    const internal = await account();
    const labelled = await account();
    const external = await makeAccount(db);
    for (const { user } of [internal, labelled]) {
      await db.query(
        "INSERT INTO public.internal_accounts(account_id, class) VALUES ($1, 'engine')",
        [user],
      );
    }
    await db.query("INSERT INTO public.internal_keys(key_id, class) VALUES ($1, 'engine')", [
      labelled.key,
    ]);
    await db.query("UPDATE public.api_keys SET user_id = $1 WHERE id = $2", [
      external,
      labelled.key,
    ]);
    await read(internal, { cached: true });
    await read({ user: external, key: labelled.key }, { cached: true });
    expect(await reading()).toEqual(expected);
  });

  it("uses every exclusion even when the internal list exceeds a REST page", async () => {
    await db.exec(`
      INSERT INTO auth.users (id) SELECT gen_random_uuid() FROM generate_series(1, 1001);
      INSERT INTO public.internal_accounts (account_id, class)
        SELECT id, 'smoke' FROM auth.users;
      INSERT INTO public.api_keys (user_id, prefix, key_hash, last_four)
        SELECT id, 'synthetic', md5(id::text), 'none' FROM auth.users;
      INSERT INTO public.usage_events
        (user_id, api_key_id, tool, endpoint, product_returned, confidence, calibration_version, created_at)
        SELECT user_id, id, 'read_product', '/api/mcp', true, 0.9, 'fixture', '2020-11-02T06:00:00Z'
        FROM public.api_keys;
    `);
    const external = await account();
    await read(external);
    expect(await reading()).toEqual({
      ...expected,
      current_keys: 1,
      weekly_builders: 1,
      trusted_reads_30d: 1,
    });
  });

  it("keeps the ISO Monday at year rollover and counts more than a REST page", async () => {
    const a = await account();
    await db.query(
      `INSERT INTO public.usage_events
         (user_id, api_key_id, tool, endpoint, product_returned, confidence, calibration_version, created_at)
       SELECT $1, $2, 'read_product', '/api/v1/read_product', true, 0.9, 'fixture', '2020-12-28T00:00:00Z'
       FROM generate_series(1, 1001)`,
      [a.user, a.key],
    );
    expect(await reading("2021-01-01T09:00:00Z")).toEqual({
      ...expected,
      week_of: "2020-12-28",
      previous_week_of: "2020-12-21",
      current_keys: 1,
      weekly_builders: 1,
      trusted_reads_30d: 1001,
    });
    expect(await reading("2021-01-04T00:00:00Z")).toEqual({
      ...expected,
      week_of: "2021-01-04",
      previous_week_of: "2020-12-28",
      previous_keys: 1,
      trusted_reads_30d: 1001,
    });
  });
});
