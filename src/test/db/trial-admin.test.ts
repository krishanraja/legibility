import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { trialPage } from "@/lib/api/trial-report";
import { MIGRATIONS_DIR, makeAccount, migratedDatabase } from "./supabase-stub";

let db: PGlite;
let operator: string;
let customer: string;

const grant = (user = customer, who = operator) =>
  db.query("SELECT public.admin_grant_trial($1,$2,null,2,30,25,null) AS ok", [who, user]);
const end = (who = operator) =>
  db.query("SELECT public.admin_end_trial($1,$2) AS ok", [who, customer]);
const page = async (n = 0, who = operator) => {
  const rep = await db.query<{ result: unknown }>("select public.admin_trial_page($1,$2) result", [
    who,
    n,
  ]);
  return trialPage.parse(rep.rows[0].result);
};
const state = async () =>
  (
    await db.query(
      `select count(*)::integer grants, count(ended_at)::integer ended,
(select count(*)::integer from audit_log where target=$1 and actor=$2) audits from trial_grants where account_id=$1::uuid`,
      [customer, operator],
    )
  ).rows[0];
const event = async (who: string, billable: boolean, cost: number, age = 0) => {
  await db.query(
    `insert into public.usage_events(user_id,tool,endpoint,product_returned,billable,status,cost_usd,created_at)
  values($1,'read_product','/api/v1/read_product',$2,$2,200,$3,now()- make_interval(secs=>$4))`,
    [who, billable, cost, age],
  );
};
beforeAll(async () => {
  db = await migratedDatabase();
  await db.exec(readFileSync(resolve(MIGRATIONS_DIR, "20261222210000_trial_admin.sql"), "utf8"));
}, 60000);
beforeEach(async () => {
  await db.exec("BEGIN");
  operator = await makeAccount(db);
  customer = await makeAccount(db);
  await db.query("insert into user_roles(user_id,role) values($1,'admin')", [operator]);
  await db.exec("SET LOCAL ROLE service_role");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
afterAll(async () => db?.close());

describe("operator decisions", () => {
  it("commits a grant or end exactly once with the operator and target", async () => {
    expect((await grant()).rows).toEqual([{ ok: true }]);
    expect(await state()).toEqual({ grants: 1, ended: 0, audits: 1 });
    expect((await end()).rows).toEqual([{ ok: true }]);
    expect((await end()).rows).toEqual([{ ok: false }]);
    expect(await state()).toEqual({ grants: 1, ended: 1, audits: 2 });
    expect(
      (await db.query("select action,meta from audit_log where actor=$1 order by id", [operator]))
        .rows,
    ).toEqual([
      { action: "trial.granted", meta: { allowance: 2, days: 30, cost_fuse_cents: 25 } },
      { action: "trial.ended", meta: {} },
    ]);
    await db.exec("savepoint repeated");
    await expect(grant()).rejects.toMatchObject({ code: "23505" });
    await db.exec("rollback to repeated");
    expect(await state()).toEqual({ grants: 1, ended: 1, audits: 2 });
  });
  it.each(["skip", "raise"])("rolls back both decisions on audit failure %s", async (kind) => {
    await db.exec(`RESET ROLE;
    create function public.reject_audit() returns trigger language plpgsql as $$
    begin ${kind === "skip" ? "return null;" : "raise exception 'audit failed';"} end; $$;
    create trigger no_audit before insert on public.audit_log for each row execute function public.reject_audit();
    SET LOCAL ROLE service_role;
    savepoint blocked;`);
    await expect(grant()).rejects.toMatchObject({ code: "P0001" });
    await db.exec("rollback to blocked");
    expect(await state()).toEqual({ grants: 0, ended: 0, audits: 0 });
    await db.query("select public.grant_trial($1,2,30,25,null,$2)", [customer, operator]);
    await db.exec("savepoint ending");
    await expect(end()).rejects.toMatchObject({ code: "P0001" });
    await db.exec("rollback to ending");
    expect(await state()).toEqual({ grants: 1, ended: 0, audits: 0 });
  });
  it("rechecks operator authority in the same transaction", async () => {
    for (const op of [
      () => page(0, customer),
      () => grant(customer, customer),
      () => end(customer),
    ]) {
      await db.exec("SAVEPOINT denied");
      await expect(op()).rejects.toMatchObject({ code: "42501" });
      await db.exec("rollback to denied");
    }
    expect(await state()).toEqual({ grants: 0, ended: 0, audits: 0 });
  });
  it("binds both the decision and the displayed address to the current sign-in identity", async () => {
    await db.exec("reset role");
    const old = customer + "@example.test",
      address = "new-" + old;
    await db.query("update public.profiles set email=$2 where id=$1", [customer, old]);
    await db.query("update auth.users set email=$2 where id=$1", [customer, address]);
    await db.exec("set local role service_role");
    const byAddress = (email: string, id: string | null = null) =>
      db.query("select public.admin_grant_trial($1,$2,$3,2,30,25,null) ok", [operator, id, email]);
    for (const op of [() => byAddress(old), () => byAddress(address, customer)]) {
      await db.exec("savepoint bad_id");
      await expect(op()).rejects.toMatchObject({ code: "22023" });
      await db.exec("rollback to bad_id");
    }
    expect(await state()).toEqual({ grants: 0, ended: 0, audits: 0 });
    expect((await byAddress(address.toUpperCase())).rows).toEqual([{ ok: true }]);
    expect((await page()).trials[0]).toMatchObject({ account_id: customer, label: address });
    expect(await state()).toEqual({ grants: 1, ended: 0, audits: 1 });
  });

  it("cannot grant to an ambiguous address or call the identity helper directly", async () => {
    await db.exec("reset role");
    await db.query("update auth.users set email=$1 where id in ($2,$3)", [
      customer + "@example.test",
      customer,
      operator,
    ]);
    await db.exec("set local role service_role");
    expect(
      (
        await db.query(
          "select has_function_privilege('service_role','public.admin_target(uuid,text)','EXECUTE') allowed",
        )
      ).rows,
    ).toEqual([{ allowed: false }]);
    await expect(
      db.query("select public.admin_grant_trial($1,null,$2,2,30,25,null)", [
        operator,
        customer + "@example.test",
      ]),
    ).rejects.toMatchObject({ code: "22023" });
  });

  it("keeps all report and mutation functions out of the browser", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const r = await db.query(
        `select has_function_privilege($1,oid,'EXECUTE') allowed from pg_proc where proname in ('admin_grant_trial','admin_end_trial','admin_trial_page')`,
        [role],
      );
      expect(r.rows).toEqual(Array(3).fill({ allowed: role === "service_role" }));
    }
  });
});

describe("trial snapshot", () => {
  it("returns a true empty count and clamps a stale page number", async () => {
    expect(await page(3)).toMatchObject({
      count: 0,
      page: 0,
      trials: [],
      measurement: { calls: 0, avg_usd: null },
    });
    await expect(page(-1)).rejects.toMatchObject({ code: "22023" });
  });
  it("slices a tied list in stable order and rejects truncated, repeated or unknown records", async () => {
    await db.exec("reset role");
    await db.exec(`with u as (insert into auth.users(id) select gen_random_uuid() from generate_series(1,51) returning id)
      insert into trial_grants(account_id,starts_at,ends_at,allowance,cost_fuse_cents) select id,now(),now()+interval '2 days',2,25 from u;
      set local role service_role`);
    const a = await page(),
      b = await page(1),
      c = await page(4);
    expect([a.count, b.count, c.count, c.page, c.trials.length]).toEqual([51, 51, 51, 2, 1]);
    const ids = [...a.trials, ...b.trials, ...c.trials].map((t) => t.account_id);
    expect(ids).toEqual([...new Set(ids)].sort());
    for (const modified of [
      { ...a, trial: [] },
      { ...a, trials: a.trials.slice(1) },
      { ...a, trials: a.trials.map(() => a.trials[0]) },
      { ...a, measurement: { ...a.measurement, calls: 1 } },
      { ...a, page: 5 },
      { ...a, trials: [{ ...a.trials[0], state: "unknown" }] },
    ]) {
      expect(trialPage.safeParse(modified).success).toBe(false);
    }
  });
  it("counts billable reads and all cost since grant, including failed calls", async () => {
    await grant();
    await event(customer, true, 0.05, 1);
    await event(customer, true, 0.05);
    expect((await page()).trials[0]).toMatchObject({ state: "active", used: 1, cost_cents: 5 });
    await event(customer, false, 0.2);
    expect((await page()).trials[0]).toMatchObject({ state: "cost", used: 1, cost_cents: 25 });
    expect(
      (await db.query("select plan_id from public.entitlement_check($1)", [customer])).rows,
    ).toEqual([{ plan_id: "free" }]);
    await event(customer, true, 0.05);
    expect((await page()).trials[0]).toMatchObject({ state: "allowance", used: 2, cost_cents: 30 });
  });
  it("displays paid priority without changing the subscription or grant", async () => {
    await grant();
    await db.query(
      "insert into subscriptions (user_id,plan_id,status) values($1,'starter','active')",
      [customer],
    );
    expect((await page()).trials[0]).toMatchObject({ state: "paid" });
    expect(await state()).toEqual({ grants: 1, ended: 0, audits: 1 });
  });
  it("bounds ended and expired reads and identifies future windows", async () => {
    await db.query(
      `insert into trial_grants(account_id,starts_at,ends_at,ended_at,allowance,cost_fuse_cents)
  values($1,now()-interval '1 day',now()+interval '10 days',now()-interval '1 hour',2,25)`,
      [customer],
    );
    await event(customer, true, 0.1, 3601);
    await event(customer, true, 0.1, 3600);
    await event(customer, true, 0.1);
    expect((await page()).trials[0]).toMatchObject({ state: "ended", used: 1, cost_cents: 10 });
    await db.exec("update trial_grants set ended_at=null,ends_at=now()-interval '1 hour'");
    expect((await page()).trials[0]).toMatchObject({ state: "expired", used: 1 });
    await db.exec(
      "update trial_grants set starts_at=now()+interval '1 day',ends_at=now()+interval '2 days'",
    );
    expect((await page()).trials[0]).toMatchObject({ state: "scheduled", used: 0 });
  });
});
