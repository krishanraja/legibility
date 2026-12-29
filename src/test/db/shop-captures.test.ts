import type { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAccount, migratedDatabase } from "./supabase-stub";

let db: PGlite, user: string;
beforeAll(async () => {
  db = await migratedDatabase();
  user = await makeAccount(db);
}, 60000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK;");
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

describe("shop captures", () => {
  it("keeps a sealed capture and refuses a later change or delete", async () => {
    const statement = '{"v":1,"kind":"capture"}';
    await db.query(
      `INSERT INTO public.shop_captures
        (id, page, shop, kind, statement, sha256, page_sha256, stamp, stamped_at, source)
       VALUES ($1, 'shop.example/lamp', 'shop.example', 'product', $2, $3, $4, 'stamp', now(), 'check')`,
      ["abcdefghijklmnopqrstuv", statement, sha(statement), "b".repeat(64)],
    );
    await db.exec("SAVEPOINT guard");
    await expect(
      db.query(`UPDATE public.shop_captures SET shop = 'other.example'`),
    ).rejects.toThrow(/never changed/);
    await db.exec("ROLLBACK TO guard");
    await expect(db.query(`DELETE FROM public.shop_captures`)).rejects.toThrow(/never changed/);
  });

  it("keeps an evidence plan for one account", async () => {
    await db.query(`INSERT INTO public.evidence_plans (user_id, status) VALUES ($1, 'active')`, [
      user,
    ]);
    const rows = await db.query(`SELECT status FROM public.evidence_plans WHERE user_id = $1`, [
      user,
    ]);
    expect(rows.rows).toEqual([{ status: "active" }]);
  });
});
