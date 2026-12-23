import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { internalPage } from "@/lib/api/internal-report";
import { MIGRATIONS_DIR, migratedDatabase, makeAccount, makeKey, makeRead } from "./supabase-stub";

let db: PGlite;
let op: string;
let account: string;
let key: string;
beforeAll(async () => {
  db = await migratedDatabase();
  await db.exec(readFileSync(resolve(MIGRATIONS_DIR, "20261222230000_admin_internal.sql"), "utf8"));
}, 60_000);
beforeEach(async () => {
  await db.exec("begin");
  op = await makeAccount(db);
  account = await makeAccount(db);
  key = await makeKey(db, account);
  await makeRead(db, account, key, {
    at: (await db.query<{ at: Date }>("select now() as at")).rows[0].at.toISOString(),
  });
  await db.query("insert into user_roles(user_id,role) values($1,'admin')", [op]);
  await db.exec("set local role service_role");
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db?.close();
});

const page = async (n = 0) => {
  const r = await db.query<{ page: unknown }>("select public.admin_internal_page($1,$2) page", [
    op,
    n,
  ]);
  return internalPage.parse(r.rows[0].page);
};
const add = (cls = "ci") =>
  db.query("select public.admin_internal_account($1,$2,null,$3,null,null) changed", [
    op,
    account,
    cls,
  ]);
const remove = (time: string, cls = "ci") =>
  db.query("select public.admin_internal_account($1,$2,null,null,$3,$4) changed", [
    op,
    account,
    cls,
    time,
  ]);
const label = (cls: string | null, old: string | null = null) =>
  db.query("select public.admin_internal_key($1,$2,$3,$4) changed", [op, key, cls, old]);
const state = async () =>
  (
    await db.query(
      `select
  (select count(*) from public.internal_accounts) accounts,
  (select count(*) from public.internal_keys) labels,
  (select count(*) from public.northstar_weekly_keys()) external,
  (select count(*) from public.audit_log where actor=$1) audits`,
      [op],
    )
  ).rows[0];

async function fails(cmd: () => Promise<unknown>, code: string) {
  await db.exec("savepoint failed");
  await expect(cmd()).rejects.toMatchObject({ code });
  await db.exec("rollback to failed");
}
describe("internal measurement decisions", () => {
  it("does not change the measured population without an audit receipt", async () => {
    await db.exec(`reset role;
   create function public.no_audit() returns trigger language plpgsql as $$ begin return null; end; $$;
   create trigger suppress before insert on public.audit_log for each row execute function public.no_audit();
   set local role service_role`);
    await fails(() => add(), "P0001");
    expect(await state()).toEqual({ accounts: 0, labels: 0, external: 1, audits: 0 });
  });
  it("commits matching audit entries, ignores duplicate retries and records the removed key labels", async () => {
    expect((await add()).rows).toEqual([{ changed: true }]);
    expect((await add()).rows).toEqual([{ changed: false }]);
    const t = (await page()).accounts[0].added_at;
    expect((await label("demo")).rows).toEqual([{ changed: true }]);
    expect((await label("demo")).rows).toEqual([{ changed: false }]);
    expect(await state()).toEqual({ accounts: 1, labels: 1, external: 0, audits: 2 });
    expect((await remove(t)).rows).toEqual([{ changed: true }]);
    await fails(() => remove(t), "22023");
    expect(await state()).toEqual({ accounts: 0, labels: 0, external: 1, audits: 3 });
    const audits = await db.query(
      "select meta from audit_log where actor=$1 and target=$2 and action='internal_account.removed'",
      [op, account],
    );
    expect(audits.rows).toEqual([
      { meta: { class: "ci", removed_key_classes: { [key]: "demo" } } },
    ]);
  });
  it("rejects a stale removal or label change and a key without an internal parent", async () => {
    await fails(() => label("demo"), "23514");
    await fails(() => add("random"), "23514");
    await add();
    const t = (await page()).accounts[0].added_at;
    await label("demo");
    await fails(() => label("registry", "smoke"), "22023");
    await label(null, "demo");
    await add("engine");
    await fails(() => remove(t), "22023");
    await fails(() => remove("2000-01-01T00:00:00Z", "engine"), "22023");
    expect(await state()).toEqual({ accounts: 1, labels: 0, external: 0, audits: 4 });
  });
  it("rechecks the operator and exposes no browser functions", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const r = await db.query(
        "select has_function_privilege($1,oid,'EXECUTE') allowed from pg_proc where proname in ('admin_internal_page','admin_internal_account','admin_internal_key')",
        [role],
      );
      expect(r.rows).toEqual(Array(3).fill({ allowed: role === "service_role" }));
    }
    await db.query("delete from user_roles where user_id=$1", [op]);
    for (const action of [() => add(), () => label("ci"), () => page()])
      await fails(action, "42501");
    expect(await state()).toEqual({ accounts: 0, labels: 0, external: 1, audits: 0 });
  });
  it("pages tied members without leaking key hashes or stale display addresses", async () => {
    expect(await page(100)).toEqual({ count: 0, page: 0, page_size: 25, accounts: [] });
    await fails(() => page(-1), "22023");
    const email = account + "@example.test";
    await db.exec("reset role");
    await db.query("update auth.users set email=$2 where id=$1", [account, email]);
    await db.query("update api_keys set revoked_at=now() where id=$1", [key]);
    await makeKey(db, account);
    await db.exec(`with u as (insert into auth.users(id) select gen_random_uuid() from generate_series(1,50) returning id)
   insert into public.internal_accounts(account_id,class) select id,'ci' from u;
   set local role service_role;`);
    await db.query("select public.admin_internal_account($1,null,$2,'smoke',null,null)", [
      op,
      email,
    ]);
    await label("registry");
    const a = await page(),
      b = await page(1),
      c = await page(5);
    const all = [...a.accounts, ...b.accounts, ...c.accounts];
    const ids = all.map((r) => r.account_id);
    expect([a.count, c.page, ids.length]).toEqual([51, 2, 51]);
    expect(ids).toEqual([...new Set(ids)].sort());
    const selected = all.find((r) => r.account_id === account)!;
    expect(selected).toMatchObject({ label: email, class: "smoke" });
    expect(selected.keys).toHaveLength(2);
    expect(selected.keys.find((k) => k.key_id === key)).toEqual({
      key_id: key,
      class: "registry",
      revoked: true,
      prefix: "synthetic",
      last_four: "none",
    });
    for (const changed of [
      { ...a, accounts: [] },
      { ...a, accounts: a.accounts.map(() => a.accounts[0]) },
      { ...a, page: 6 },
      { ...a, accounts: a.accounts.map((r) => ({ ...r, keys: selected.keys })) },
      {
        ...a,
        count: 1,
        accounts: [{ ...selected, keys: [{ ...selected.keys[0], key_hash: "no" }] }],
      },
      { ...a, count: 1, accounts: [{ ...selected, class: "outside" }] },
    ])
      expect(internalPage.safeParse(changed).success).toBe(false);
  });
});
