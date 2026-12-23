import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { migratedDatabase } from "./supabase-stub";

let db: PGlite;
beforeAll(async () => {
  db = await migratedDatabase();
}, 120_000);
afterAll(async () => {
  await db.close();
});

const email = "synthetic-buyer";
const sample = {
  host: "shop.example",
  checked_at: "2026-12-21T20:00:00Z",
  readable: true,
  failure_reason: null,
  checker_version: 2,
  method: "jsonld",
  detail: "1 JSON-LD block",
  http_status: 200,
  envelope_hash: "b".repeat(64),
};
async function save(hash = "b", host = "shop.example", address = email) {
  return (
    await db.query<{ capture_id: string; emailed: boolean; created: boolean }>(
      "select * from public.save_domain_check($1,$2)",
      [address, JSON.stringify({ ...sample, host, envelope_hash: hash.repeat(64) })],
    )
  ).rows[0];
}

it.each(["anon", "authenticated"])(
  "%s cannot submit unsigned evidence to the new function",
  async (role) => {
    await db.exec("set role " + role);
    try {
      await expect(save()).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  },
);

it("preserves older tag counts and retires the old API upsert", async () => {
  const legacy = { ...sample, checker_version: undefined, host: "earlier.example" };
  const args = ["synthetic-earlier", JSON.stringify(legacy)];
  await db.query(
    `with previous as (
      insert into domain_checks(host,checked_at,readable,method,detail,envelope_hash)
      values ($2::jsonb->>'host',now(),true,'jsonld','1 JSON-LD block',$2::jsonb->>'envelope_hash')
      returning id
    ) insert into check_captures(email,check_id) select $1,id from previous`,
    args,
  );
  await db.exec("set role service_role");
  try {
    await expect(db.query("select * from save_domain_check($1,$2)", args)).rejects.toMatchObject({
      code: "22023",
    });
    await expect(save("b", legacy.host, args[0])).rejects.toMatchObject({ code: "P0002" });
    await expect(
      db.exec("update domain_checks set checker_version=2 where checker_version is null"),
    ).rejects.toMatchObject({ code: "42501" });
    const fresh = await save("d", legacy.host, args[0]);
    expect(fresh).toMatchObject({ created: true, emailed: false });
    expect(
      (
        await db.query(
          `select checker_version,email_accepted_at from check_captures c
       join domain_checks d on d.id=c.check_id where c.email=$1
       order by checker_version nulls first`,
          [args[0]],
        )
      ).rows,
    ).toEqual([
      { checker_version: null, email_accepted_at: null },
      { checker_version: 2, email_accepted_at: null },
    ]);
  } finally {
    await db.exec("reset role");
  }
});

it.each(["domain_checks", "check_captures", "waitlist"])(
  "a refused %s rolls back all three writes",
  async (table) => {
    await db.exec(
      `alter table public.${table} add constraint fixture_fail check (false) not valid; set role service_role`,
    );
    try {
      await expect(save("a", "rollback.example", "synthetic-rollback")).rejects.toThrow(
        /fixture_fail/,
      );
    } finally {
      await db.exec(`reset role; alter table public.${table} drop constraint fixture_fail`);
    }
    const result = await db.query(`select
    (select count(*)::int from domain_checks where host='rollback.example') as evidence,
    (select count(*)::int from check_captures where email='synthetic-rollback') as links,
    (select count(*)::int from waitlist where email='synthetic-rollback') as leads`);
    expect(result.rows).toEqual([{ evidence: 0, links: 0, leads: 0 }]);
  },
);

it("reuses an acknowledged receipt, preserves admin decisions and keeps each distinct association", async () => {
  await db.exec("set role service_role");
  const first = await save();
  expect(first).toMatchObject({ emailed: false, created: true });
  expect(await save()).toEqual({ ...first, created: false });
  await db.query("update public.check_captures set email_accepted_at=now() where id=$1", [
    first.capture_id,
  ]);
  await db.query("update public.waitlist set status='approved' where email=$1", [email]);
  const next = await save("c", "second.example");
  expect(next.capture_id).not.toBe(first.capture_id);
  expect(await save()).toEqual({ ...first, emailed: true, created: false });
  expect(
    (await db.query("select status,source,company from waitlist where email=$1", [email])).rows,
  ).toEqual([{ status: "approved", source: "checker", company: "second.example" }]);
  expect(
    (await db.query("select count(*)::int as n from check_captures where email=$1", [email])).rows,
  ).toEqual([{ n: 2 }]);
  const other = await save("b", sample.host, "synthetic-second");
  expect(other.emailed).toBe(false);
  expect(other.capture_id).not.toBe(first.capture_id);
  expect(
    (await db.query("select count(*)::int as n from domain_checks where host=$1", [sample.host]))
      .rows,
  ).toEqual([{ n: 1 }]);
});
