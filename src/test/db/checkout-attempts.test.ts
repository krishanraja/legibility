import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect } from "vitest";
import { makeAccount, migratedDatabase } from "./supabase-stub";

let db: PGlite, user: string, other: string;
beforeAll(async () => {
  db = await migratedDatabase();
  user = await makeAccount(db);
  other = await makeAccount(db);
  await db.exec(
    "UPDATE public.plans SET stripe_price_id='price_'||id WHERE id in ('starter','growth')",
  );
}, 60000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK;");
});

type Result = { state: string; id: string; plan: string; session: string | null; current: boolean };
const starter = { included: 5000, overageMicros: 10000, perMinute: 600 };
const growth = { included: 50000, overageMicros: 5000, perMinute: 3000 };
const reserve = (
  plan = "starter",
  prior?: string,
  session?: string,
  owner = user,
  amount = plan === "growth" ? 19900 : 2900,
  terms: unknown = plan === "growth" ? growth : starter,
) =>
  db
    .query<{
      r: Result;
    }>("SELECT public.checkout_attempt($1,$2,$3,$4,$5,$6) r", [
      owner,
      plan,
      amount,
      terms,
      prior ?? null,
      session ?? null,
    ])
    .then((q) => q.rows[0].r);

describe("a customer can resume one checkout at a time", () => {
  it("binds the link before delivery and serialises retries on both plans", async () => {
    const one = await reserve();
    expect(one).toMatchObject({ state: "ready", plan: "starter", session: null, current: true });
    expect(await reserve()).toEqual(one);
    expect(await reserve("growth")).toEqual({ state: "pending" });
    expect(await reserve("starter", one.id, "cs_first")).toEqual({ state: "saved" });
    expect(await reserve("starter", one.id, "cs_first")).toEqual({ state: "saved" });
    expect(await reserve("starter", one.id, "cs_second")).toEqual({ state: "changed" });
    expect(await reserve("growth")).toEqual({ ...one, session: "cs_first", current: false });
    expect(await reserve()).toEqual({ ...one, session: "cs_first" });
    const next = await reserve("growth", one.id);
    expect(next.id).not.toBe(one.id);
    expect(next).toMatchObject({ plan: "growth", current: true, session: null });
    expect(await reserve("starter", one.id, "cs_first")).toEqual({ state: "changed" });
    expect(await reserve("starter", one.id)).toEqual({ state: "changed" });
    expect(await reserve("growth")).toEqual(next);
    expect((await db.query("SELECT * FROM public.subscriptions")).rows).toHaveLength(0);
  });
  it("refuses unknown terms, a stale quote, a changed owner and a fabricated link", async () => {
    expect(await reserve("unknown")).toEqual({ state: "unavailable" });
    expect(await reserve("free")).toEqual({ state: "unavailable" });
    expect(await reserve("starter", undefined, undefined, user, 3000)).toEqual({
      state: "unavailable",
    });
    const one = await reserve();
    expect(await reserve("starter", one.id, "cs_first", other)).toEqual({ state: "changed" });
    expect(await reserve("growth", one.id, "cs_first")).toEqual({ state: "changed" });
    expect(await reserve("starter", one.id, "not a session")).toEqual({ state: "changed" });
    expect(await reserve("starter", one.id)).toEqual({ state: "changed" });
    await db.exec(
      "RESET ROLE; UPDATE public.plans SET stripe_price_id='price_new' WHERE id='starter'; SET LOCAL ROLE service_role;",
    );
    expect(await reserve("starter", one.id, "cs_first")).toEqual({ state: "changed" });
    expect(await reserve()).toEqual({ state: "pending" });
    await db.exec(
      "RESET ROLE; UPDATE public.checkout_attempts SET created_at=now()-interval '3 min'; SET LOCAL ROLE service_role;",
    );
    const changed = await reserve();
    expect(changed.id).not.toBe(one.id);
    expect(changed).toMatchObject({ state: "ready", price: "price_new" });
    await db.exec(
      "RESET ROLE; UPDATE public.plans SET active=false WHERE id='starter'; SET LOCAL ROLE service_role;",
    );
    expect(await reserve()).toEqual({ state: "unavailable" });
  });
  it("matches the displayed quantity, rate and request budget without trusting a client summary", async () => {
    for (const wrong of [
      null,
      {},
      growth,
      { ...starter, overageMicros: 1000 },
      { ...starter, perMinute: 60 },
      { ...starter, included: "5000" },
      { ...starter, extra: true },
    ]) {
      expect(await reserve("starter", undefined, undefined, user, 2900, wrong)).toEqual({
        state: "unavailable",
      });
    }
    expect((await db.query("select * from checkout_attempts")).rows).toHaveLength(0);
  });
  it("compares the quote before first disclosure, on resume and after explicit replacement", async () => {
    const one = await reserve();
    const change = async (n: number) =>
      db.exec(
        `RESET ROLE; update public.plans set included_calls=${n} where id='starter'; SET LOCAL ROLE service_role;`,
      );
    await change(250);
    const revised = { ...starter, included: 250 };
    const retry = (id?: string, session?: string) =>
      reserve("starter", id, session, user, 2900, revised);
    expect(await reserve("starter", one.id, "cs_original")).toEqual({ state: "unavailable" });
    expect(await retry(one.id, "cs_original")).toEqual({ state: "changed" });
    await change(5000);
    expect(await reserve("starter", one.id, "cs_original")).toEqual({ state: "saved" });
    await change(250);
    expect(await reserve()).toEqual({ state: "unavailable" });
    expect(await retry()).toMatchObject({ id: one.id, session: "cs_original", current: false });
    const next = await retry(one.id);
    expect(next.id).not.toBe(one.id);
    expect(await retry(next.id, "cs_next")).toEqual({ state: "saved" });
    expect((await db.query("select terms from checkout_attempts")).rows).toEqual([
      { terms: revised },
    ]);
  });
  it("rejects prices that would map to two plans during fulfilment", async () => {
    await db.exec(
      "RESET ROLE; UPDATE public.plans SET stripe_price_id='price_starter' WHERE id='growth'; SET LOCAL ROLE service_role;",
    );
    expect(await reserve()).toEqual({ state: "unavailable" });
    expect(await reserve("growth")).toEqual({ state: "unavailable" });
  });
  it("never ages away a link that could already have reached someone", async () => {
    const one = await reserve();
    await db.exec(
      "RESET ROLE; UPDATE public.checkout_attempts SET created_at=now()-interval '2 days'; SET LOCAL ROLE service_role;",
    );
    const next = await reserve();
    expect(next.id).not.toBe(one.id);
    expect(await reserve("starter", one.id, "cs_late")).toEqual({ state: "changed" });
    await reserve("starter", next.id, "cs_first");
    await db.exec(
      "RESET ROLE; UPDATE public.checkout_attempts SET created_at=now()-interval '7 days'; SET LOCAL ROLE service_role;",
    );
    expect(await reserve()).toEqual({ ...next, session: "cs_first" });
  });
  it("checks subscriptions after a delay and distinguishes cancelled orders", async () => {
    const one = await reserve();
    await db.query(
      "INSERT INTO public.subscriptions(user_id,plan_id,status,stripe_subscription_id) VALUES($1,'starter','incomplete','sub_old')",
      [user],
    );
    expect(await reserve("starter", one.id, "cs_first")).toEqual({ state: "subscribed" });
    for (const status of ["active", "trialing", "past_due"]) {
      await db.query("UPDATE public.subscriptions SET status=$1", [status]);
      expect(await reserve("growth")).toEqual({ state: "subscribed" });
    }
    await db.exec("UPDATE public.subscriptions SET status='canceled';");
    expect(await reserve()).toEqual({ ...one, canceled: "sub_old" });
  });
  it.each(["anon", "authenticated"])(
    "keeps checkout references and writes private from %s",
    async (role) => {
      const { rows } =
        await db.query(`select has_table_privilege('${role}','public.checkout_attempts','SELECT,INSERT,UPDATE,DELETE') as direct,
       has_function_privilege('${role}','public.checkout_attempt(uuid,text,integer,jsonb,uuid,text)','EXECUTE') as rpc`);
      expect(rows).toEqual([{ direct: false, rpc: false }]);
    },
  );
});
