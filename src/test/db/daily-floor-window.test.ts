import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAccount, migratedDatabase } from "./supabase-stub";

let db: PGlite;
let owner: string;
beforeAll(async () => {
  db = await migratedDatabase();
  owner = await makeAccount(db);
}, 60_000);
afterAll(async () => db?.close());

// PostgreSQL holds now() fixed throughout each scenario, down to the microsecond.
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL TIME ZONE 'UTC'; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});

async function calls(total: number, billable: number, offset = "0 seconds") {
  await db.query(
    `INSERT INTO public.usage_events (user_id, tool, billable, created_at)
     SELECT $1, 'read_product', n <= $3, now() + $4::interval
     FROM generate_series(1, $2::integer) AS n`,
    [owner, total, billable, offset],
  );
}

async function alerts() {
  await db.query("SELECT public.check_kill_floor()");
  return (
    await db.query(
      `SELECT value::float8 AS rate, delivered FROM public.ops_alerts
     WHERE kind = 'trust_floor' AND day = current_date`,
    )
  ).rows;
}

describe("the daily seven-day billable floor", () => {
  it("does not let a future call create the tenth observation", async () => {
    await calls(9, 0);
    await calls(1, 0, "1 microsecond");
    expect(await alerts()).toEqual([]);
  });

  it("does not let future billable calls conceal a real drop", async () => {
    await calls(10, 5);
    await calls(3, 3, "1 microsecond");
    const expected = [{ rate: 0.5, delivered: false }];
    expect(await alerts()).toEqual(expected);
    expect(await alerts()).toEqual(expected);
  });

  it("includes both bounds, leaves out earlier calls and preserves the 0.60 floor", async () => {
    await calls(1, 0, "-7 days -1 microsecond");
    await calls(9, 6, "-7 days");
    await calls(1, 0);
    expect(await alerts()).toEqual([]);
    await calls(1, 0);
    expect(await alerts()).toEqual([{ rate: 0.5455, delivered: false }]);
  });

  it("a supervised replay in another time zone still checks the same UTC day", async () => {
    await calls(10, 5);
    await db.exec(`
      SET LOCAL TIME ZONE 'Pacific/Kiritimati';
      SELECT public.check_kill_floor();
      SET LOCAL TIME ZONE 'Pacific/Honolulu';
      SELECT public.check_kill_floor();
    `);
    const { rows } = await db.query(`
      SELECT day = (now() AT TIME ZONE 'UTC')::date AS utc
      FROM public.ops_alerts WHERE kind = 'trust_floor'`);
    expect(rows).toEqual([{ utc: true }]);
  });

  it("replays the same completed UTC day from any zone, with both midnight edges", async () => {
    await db.query(
      `insert into usage_events(user_id,tool,status,billable,latency_ms,cost_usd,created_at)
       select $1,'read_product',status,billed,ms,cost,date_trunc('day',now())-age
       from (values
         (200,true,50,.001,interval '1 day 1 microsecond'),
         (200,true,100,.001,interval '1 day'),
         (503,false,400,.003,interval '1 microsecond'),
         (200,false,null,0,interval '0 seconds')
       ) as events(status,billed,ms,cost,age)`,
      [owner],
    );
    for (const zone of ["Pacific/Kiritimati", "America/New_York", "UTC"]) {
      await db.exec(`set local time zone '${zone}'; select public.compute_ops_daily()`);
      const { rows } = await db.query(`
        select day=(now() at time zone 'UTC')::date-1 as yesterday,total_calls,trusted_reads,
               error_calls,active_accounts,avg_latency_ms::float as ms,
               total_cost_usd::float as cost,trust_rate::float as rate
        from public.ops_daily`);
      expect(rows).toEqual([
        {
          yesterday: true,
          total_calls: 2,
          trusted_reads: 1,
          error_calls: 1,
          active_accounts: 1,
          ms: 250,
          cost: 0.004,
          rate: 0.5,
        },
      ]);
    }
  });
  it.each([
    "null",
    "(now() at time zone 'UTC')::date",
    "(now() at time zone 'UTC')::date+1",
    "'-infinity'::date",
  ])("does not certify an incomplete or invalid day (%s)", async (input) => {
    await expect(db.query(`select public.compute_ops_daily(${input})`)).rejects.toThrow(
      /completed UTC day/,
    );
  });
  it("keeps the completed-day writer service only", async () => {
    const { rows } =
      await db.query(`select has_function_privilege('anon','public.compute_ops_daily(date)','EXECUTE') as anon,
      has_function_privilege('authenticated','public.compute_ops_daily(date)','EXECUTE') as signed_in,
      has_function_privilege('service_role','public.compute_ops_daily(date)','EXECUTE') as service`);
    expect(rows).toEqual([{ anon: false, signed_in: false, service: true }]);
  });
  it("keeps the scheduled function closed to public application roles", async () => {
    const { rows } = await db.query(
      `SELECT has_function_privilege('anon', 'public.check_kill_floor()', 'EXECUTE') AS anon,
              has_function_privilege('authenticated', 'public.check_kill_floor()', 'EXECUTE') AS signed_in,
              has_function_privilege('service_role', 'public.check_kill_floor()', 'EXECUTE') AS service`,
    );
    expect(rows).toEqual([{ anon: false, signed_in: false, service: true }]);
  });
});
