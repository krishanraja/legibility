import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import archive from "../../data/archived-evaluation.json";
import { readTotals, evaluation, methodReport, monthlyReport } from "@/lib/api/metric-report";
import { migratedDatabase, MIGRATIONS_DIR, makeAccount, makeKey, makeRead } from "./supabase-stub";

let db: PGlite;
let actor: string;
let asOf: Date;
beforeAll(async () => {
  db = await migratedDatabase();
  await db.exec(readFileSync(resolve(MIGRATIONS_DIR, "20261222220000_admin_metrics.sql"), "utf8"));
}, 60_000);
beforeEach(async () => {
  await db.exec("begin");
  actor = await makeAccount(db);
  const now = await db.query<{ at: Date }>("select now() as at");
  asOf = now.rows[0].at;
  await db.query("insert into user_roles(user_id,role) values($1,'admin')", [actor]);
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db?.close();
});

// Parse the JSONB value that PostgREST serializes. A direct numeric
// query in the embedded test client would return decimal strings.
const readReport = async (name: "trust_rate_by_method" | "kill_dashboard") =>
  (
    await db.query<{ report: Record<string, unknown> }>(
      `select to_jsonb(r) report from public.${name}() r`,
    )
  ).rows.map((r) => r.report);

const totals = async (who = actor) =>
  (
    await db.query<{ report: Record<string, unknown> }>(
      "select to_jsonb(t) as report from admin_read_totals($1) t",
      [who],
    )
  ).rows.map((r) => r.report);

describe("dashboard readings", () => {
  it("measures returning accounts only across closed weeks and counts zero billable callers", async () => {
    const other = await makeAccount(db);
    const internal = await makeAccount(db);
    await db.query("insert into internal_accounts(account_id,class) values($1,'ci')", [internal]);
    await db.exec("set local time zone 'UTC'");
    await db.query(
      `insert into usage_events(user_id,tool,billable,created_at)
      select caller::uuid,'read_product',billed,date_trunc('week',now())-days*interval '1 day'
      from (values ($1,true,14),($1,true,13),($2,false,12),($3,true,10),($2,false,7),($1,false,0))
      as attempts(caller,billed,days)`,
      [actor, other, internal],
    );
    await db.exec("set local time zone 'America/Los_Angeles'; set local role service_role");
    const query = readFileSync(resolve(MIGRATIONS_DIR, "../../scripts/weekly-cohorts.sql"), "utf8");
    const { rows } = await db.query(query);
    expect(rows).toHaveLength(8);
    for (const row of rows.slice(0, 6)) {
      expect(row).toMatchObject({
        active: 0,
        median_billable: null,
        returning: 0,
        return_share: null,
      });
    }
    expect(rows[6]).toMatchObject({ active: 2, median_billable: 1, returning: 1 });
    expect(Number((rows[6] as { return_share: string }).return_share)).toBe(0.5);
    expect(rows[7]).toMatchObject({
      active: 1,
      median_billable: 0,
      returning: null,
      return_share: null,
    });
  });
  it("keeps Monday UTC calls in their week and excludes later events in the account series", async () => {
    await db.query(
      `insert into public.usage_events(user_id,tool,billable,created_at)
       select $1,'read_product',n=1,
              (date_trunc('week',now() at time zone 'UTC') at time zone 'UTC')+n*interval '7 days'
         from generate_series(0,1) n`,
      [actor],
    );
    await db.exec("set local role service_role; set local time zone 'America/New_York'");
    const { rows } = await db.query(
      `select week=date_trunc('week',now() at time zone 'UTC')::date as this_week,
              total_calls,trusted_reads from public.northstar_weekly()`,
    );
    expect(rows).toEqual([{ this_week: true, total_calls: 1, trusted_reads: 0 }]);
  });
  it("limits monthly warnings to elapsed time and labels URL input share without guessing difficulty", async () => {
    const other = await makeAccount(db);
    const key = await makeKey(db, actor);
    await db.query(
      `insert into public.usage_events(user_id,api_key_id,tool,endpoint,request_id,domain,status,
                 product_returned,confidence,calibration_version,billable,created_at)
       select $1,$2,'read_product','/api/mcp','obs'||n,
              case n when 1 then 'fixture.test' when 2 then 'gtin:' when 3 then 'name:' end,
              200,n<=2,case when n<=2 then .9 else .4 end,'local',n<=2,now()
       from generate_series(1,4) n`,
      [actor, key],
    );
    await db.query("insert into internal_accounts(account_id,class) values($1,'ci')", [actor]);
    await db.query(
      `insert into public.usage_events(user_id,tool,domain,billable,created_at)
       values ($1,'read_product','future.test',true,now()+interval '1 microsecond')`,
      [other],
    );
    await db.query("select record_read_outcome($1,$2,'obs1',null,'purchased',null,null,null)", [
      actor,
      key,
    ]);
    await db.exec("update outcome_reports set created_at=now()+interval '1 microsecond'");
    for (const role of ["anon", "authenticated", "service_role"]) {
      const { rows } = await db.query(
        "select has_function_privilege($1,'public.kill_dashboard()','EXECUTE') allowed",
        [role],
      );
      expect(rows).toEqual([{ allowed: role === "service_role" }]);
    }
    await db.exec("set local role service_role");
    const signals = monthlyReport.parse(await readReport("kill_dashboard"));
    const byName = Object.fromEntries(signals.map((r) => [r.signal, r]));
    expect(byName).toMatchObject({
      live_trust_rate: { value: 0.5, status: "RED" },
      active_accounts_28d: { value: 1 },
      outcome_reports_30d: { value: 0 },
      hard_domain_share: {
        value: 0.25,
        status: "info",
        red_threshold: "URL inputs among all calls",
      },
    });
    for (const row of signals) expect(row.red_threshold).not.toMatch(/kill|anti-bot/i);
  });
  it("keeps missing, incomplete and impossible readings distinct from a measured zero", async () => {
    await db.exec("set local role service_role");
    const rows = await totals();
    expect(readTotals(rows, asOf)).toMatchObject({
      keys: 0,
      trustedReads: 0,
      billable: 0,
      accounts: 0,
    });
    const r = rows[0];
    for (const incomplete of [
      null,
      [],
      [r, r],
      [{ ...r, trusted_reads: null }],
      [{ ...r, billable_reads: "0" }],
      [{ ...r, trusted_reads: 1 }],
      [{ ...r, external_keys: 1 }],
      [{ ...r, week_start: "2000-01-03" }],
      [{ ...r, iso_week: "1900-W01" }],
      [{ ...r, billable_reads: 1 }],
      [{ ...r, external_keys: 1, trusted_reads: 1 }],
      [{ ...r, active_accounts: -1 }],
    ])
      expect(readTotals(incomplete, asOf)).toBeNull();
    expect(monthlyReport.safeParse(await readReport("kill_dashboard")).success).toBe(true);
    expect(methodReport.parse(await readReport("trust_rate_by_method"))).toEqual([]);
  });
  it("agrees with the scheduled reader and canonical per-key query beyond the REST row cap", async () => {
    await db.exec(`
   create temp table cohort as select gen_random_uuid() uid,gen_random_uuid() kid,i from generate_series(1,1003) i;
   insert into auth.users(id) select uid from cohort;
   insert into api_keys(id,user_id,prefix,key_hash,last_four)
     select kid,uid,'sample',md5(kid::text),'demo' from cohort;
   insert into internal_accounts(account_id,class) select uid,'ci' from cohort where i=1002;
   insert into usage_events(user_id,api_key_id,tool,endpoint,product_returned,confidence,calibration_version,status,billable,created_at)
    select uid,kid,'read_product','/api/mcp',true,.94,'local',200,true,
      case when i=1003 then now()+interval '2 days' else now() end from cohort cross join generate_series(1,2);
   update api_keys set revoked_at=now() where id in(select kid from cohort where i=1);
   set local role service_role;
   `);
    const r = readTotals(await totals(), asOf);
    expect(r).toMatchObject({ keys: 1001, trustedReads: 2002, accounts: 1001, billable: 2002 });
    expect(
      (await db.query("select current_keys,weekly_builders from production_readings(now())")).rows,
    ).toEqual([{ current_keys: r!.keys, weekly_builders: r!.accounts }]);
    expect(
      (await db.query("select count(*) keys,sum(trusted_reads) reads from northstar_weekly_keys()"))
        .rows,
    ).toEqual([{ keys: r!.keys, reads: r!.trustedReads }]);
  });
  it("a key can rotate without turning one account into two builders", async () => {
    const u = await makeAccount(db);
    const a = await makeKey(db, u);
    await makeRead(db, u, a, { at: asOf.toISOString() });
    await db.query("update api_keys set revoked_at=now() where id=$1", [a]);
    const b = await makeKey(db, u);
    await makeRead(db, u, b, { at: asOf.toISOString() });
    expect(readTotals(await totals(), asOf)).toMatchObject({
      keys: 2,
      accounts: 1,
      trustedReads: 2,
    });
  });
  it("exposes no report to anonymous users, ordinary sessions or a non-admin actor", async () => {
    for (const role of ["anon", "authenticated"]) {
      const r = await db.query(
        "select has_function_privilege($1,oid,'EXECUTE') allowed from pg_proc where proname in ('admin_read_totals','trust_rate_by_method')",
        [role],
      );
      expect(r.rows).toEqual([{ allowed: false }, { allowed: false }]);
    }
    const customer = await makeAccount(db);
    await db.exec("set local role service_role");
    await expect(totals(customer)).rejects.toMatchObject({ code: "42501" });
  });
  it("groups by recorded method across hosts, with rounded proportions and an explicit unknown", async () => {
    await db.query(
      `insert into usage_events(user_id,tool,endpoint,domain,method,product_returned,confidence,billable,created_at)
    select $1,'read_product','/api/mcp',i::text||'.example.test',case when i<4 then 'jsonld' else null end,
     true,case when i=5 then null else .9 end,i<>2,now()+case when i>5 then interval '1 day' else interval '0' end from generate_series(1,6) i`,
      [actor],
    );
    await db.exec("set local role service_role");
    const m = await readReport("trust_rate_by_method");
    expect(methodReport.parse(m)).toEqual([
      { method: "jsonld", calls: 3, gate_pass: 2, gate_pass_rate: 0.6667 },
      { method: "unknown", calls: 1, gate_pass: 1, gate_pass_rate: 1 },
    ]);
    const k = await readReport("kill_dashboard");
    expect(monthlyReport.safeParse(k).success).toBe(true);
    expect(monthlyReport.safeParse([k[0], k[0], ...k.slice(2)]).success).toBe(false);
    expect(monthlyReport.safeParse(k.slice(0, 3)).success).toBe(false);
    expect(methodReport.safeParse([m[0], m[0]]).success).toBe(false);
    expect(methodReport.safeParse([{ ...m[0], gate_pass: 4 }]).success).toBe(false);
    expect(methodReport.safeParse([{ ...m[0], gate_pass_rate: 0.98 }]).success).toBe(false);
  });
  it("cannot display missing precision as 0 or a bound above its estimate", () => {
    const r = {
      created_at: asOf.toISOString(),
      id: "5fa9034d-3498-47be-b55e-fc0b1b51c301",
      calibration_version: "local",
      split: "test",
      n: 32,
      ece: 0.1,
      recall_gtin: 0.85,
      adversarial_rejection: 1,
      precision_at_gate: 0.93,
      precision_wilson_low: 0.86,
    };
    expect(evaluation.parse(r)).toEqual(r);
    const restored = { ...archive.reported, id: archive.id, created_at: archive.recorded_at };
    expect(evaluation.parse(restored)).toEqual(restored);
    for (const invalid of [
      { created_at: r.created_at },
      { n: 1 },
      { precision_wilson_low: 0.2 },
      { recall_gtin: 0.9 },
    ])
      expect(evaluation.safeParse({ ...restored, ...invalid }).success).toBe(false);
    for (const invalid of [
      { n: 0 },
      { n: null },
      { split: "train" },
      { id: null },
      { calibration_version: "::error" },
      { ece: -0.01 },
    ]) {
      expect(evaluation.safeParse({ ...r, ...invalid }).success).toBe(false);
    }
    for (const v of [null, "", NaN, 0.8, 1.001])
      expect(evaluation.safeParse({ ...r, precision_at_gate: v }).success).toBe(false);
  });
});
