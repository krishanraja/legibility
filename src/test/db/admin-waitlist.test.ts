import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { waitlistPage } from "@/lib/api/waitlist-report";
import { MIGRATIONS_DIR, migratedDatabase, makeAccount } from "./supabase-stub";

let db: PGlite;
let actor: string;
let id: string;
beforeAll(async () => {
  db = await migratedDatabase();
  await db.exec(readFileSync(resolve(MIGRATIONS_DIR, "20261222233000_admin_waitlist.sql"), "utf8"));
}, 60_000);
beforeEach(async () => {
  await db.exec("begin");
  actor = await makeAccount(db);
  id = randomUUID();
  await db.query("insert into user_roles(user_id,role) values($1,'admin')", [actor]);
  await db.query("insert into waitlist(id,email) values($1,$2)", [id, id + "@example.test"]);
  await db.exec("set local role service_role");
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db?.close();
});

const decide = (
  status: string,
  expected = "pending",
  approved: string | null = null,
  who = actor,
) =>
  db.query("select admin_waitlist_status($1,$2,$3,null,$4,$5) changed", [
    who,
    id,
    expected,
    approved,
    status,
  ]);
const row = async () =>
  (
    await db.query<{
      status: string;
      approved_by: string | null;
      approved_at: string | null;
      audits: number;
    }>(
      `select status,approved_by,approved_at::text,
    (select count(*) from audit_log where actor=$2 and target=$1::text) audits
   from waitlist where id=$1::uuid`,
      [id, actor],
    )
  ).rows[0];
const pending = { status: "pending", approved_by: null, approved_at: null, audits: 0 };

async function fails(op: () => Promise<unknown>, code: string) {
  await db.exec("savepoint before_op");
  await expect(op()).rejects.toMatchObject({ code });
  await db.exec("rollback to before_op");
}

describe("operator waitlist decisions", () => {
  it("stamps approvals once and clears the stamp on a new decision", async () => {
    expect((await decide("approved")).rows).toEqual([{ changed: true }]);
    const r = await row();
    expect(r).toEqual({
      status: "approved",
      approved_by: actor,
      approved_at: expect.any(String),
      audits: 1,
    });
    expect((await decide("approved")).rows).toEqual([{ changed: false }]);
    expect(await row()).toEqual(r);
    await fails(() => decide("pending", "approved", "2000-01-01T00:00:00Z"), "22023");
    await decide("rejected", "approved", r.approved_at);
    expect(await row()).toEqual({ ...pending, status: "rejected", audits: 2 });
    await decide("pending", "rejected");
    expect(await row()).toEqual({ ...pending, audits: 3 });
    const audited = await db.query(
      "select distinct meta->>'previous' previous from audit_log where target=$1 order by previous",
      [id],
    );
    expect(audited.rows).toEqual(
      ["approved", "pending", "rejected"].map((previous) => ({ previous })),
    );
  });
  it("blocks stale, invalid and missing decisions and a changed finding", async () => {
    await fails(() => decide("approved", "rejected"), "22023");
    await fails(() => decide("other"), "22023");
    expect(await row()).toEqual(pending);
    await db.query(
      `with c as (insert into domain_checks(host,checked_at,readable,envelope_hash)
     values('site.example.test',now(),true,gen_random_uuid()::text) returning id)
     update waitlist w set check_id=c.id from c where w.id=$1`,
      [id],
    );
    await fails(() => decide("approved"), "22023");
    expect(await row()).toEqual(pending);
    await db.query("delete from waitlist where id=$1", [id]);
    await fails(() => decide("approved"), "22023");
  });
  it("cannot silently record a status without an audit", async () => {
    await db.exec(`reset role;
    create function public.fail_audit() returns trigger language plpgsql as $$ begin return null; end; $$;
    create trigger block_write before insert on public.audit_log for each row execute function public.fail_audit();
    set local role service_role;`);
    await fails(() => decide("approved"), "P0001");
    expect(await row()).toEqual(pending);
  });
  it("rechecks the actor and denies direct browser calls", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const r = await db.query(
        "select has_function_privilege($1,oid,'EXECUTE') allowed from pg_proc where proname='admin_waitlist_status'",
        [role],
      );
      expect(r.rows).toEqual([{ allowed: role === "service_role" }]);
    }
    await db.query("delete from user_roles where user_id=$1", [actor]);
    await fails(() => decide("approved"), "42501");
    expect(await row()).toEqual(pending);
  });
  it("requires a complete, single matching finding and a consistent reason", () => {
    const checked_at = new Date().toISOString(),
      finding = {
        id: randomUUID(),
        host: "example.test",
        checker_version: 2,
        detail: "1 JSON-LD block",
        readable: true,
        failure_reason: null,
        checked_at,
      };
    const base = {
      id,
      email: id + "@example.test",
      company: null,
      created_at: checked_at,
      approved_at: null,
      source: null,
      status: "pending",
      check_id: null,
      domain_checks: null,
    };
    expect(waitlistPage.parse([base])[0].check).toBeNull();
    expect(waitlistPage.parse([{ ...base, domain_checks: [] }])[0].check).toBeNull();
    const complete = { ...finding, method: "jsonld", http_status: 200 };
    const found = { ...base, check_id: finding.id, domain_checks: complete };
    expect(waitlistPage.parse([found])[0].check).toEqual(finding);
    const archived = { ...found, domain_checks: { ...complete, checker_version: null } };
    expect(waitlistPage.parse([archived])[0].check).toEqual({ ...finding, checker_version: null });
    expect(waitlistPage.parse([{ ...found, domain_checks: [complete] }])[0].check).toEqual(finding);
    for (const invalid of [
      [base, base],
      [{ ...base, status: "unknown" }],
      [{ ...found, domain_checks: null }],
      [{ ...found, domain_checks: [complete, complete] }],
      [{ ...found, check_id: randomUUID() }],
      [{ ...found, domain_checks: { ...complete, detail: "No JSON-LD, 0 og: tags" } }],
      [{ ...found, domain_checks: { ...complete, host: "service.local" } }],
      [{ ...found, domain_checks: { ...complete, method: "none" } }],
      [{ ...found, domain_checks: { ...complete, failure_reason: "error" } }],
      [{ ...found, domain_checks: { ...complete, readable: false } }],
    ])
      expect(waitlistPage.safeParse(invalid).success).toBe(false);
  });
});
