import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedDatabase } from "./supabase-stub";

let db: PGlite;
beforeAll(async () => {
  db = await migratedDatabase();
}, 60000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK;");
});

const rows = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
const keep = async (list: object[]) =>
  (
    await rows<{ kept: number }>("SELECT public.keep_shop_visits($1::jsonb) AS kept", [
      JSON.stringify(list),
    ])
  )[0]!.kept;
const latest = (shop: string) =>
  rows<{ visit: { n: number } | null; hidden: boolean }>("SELECT * FROM public.shop_visit($1)", [
    shop,
  ]);
const row = (shop: string, at: string, n: number) => ({ shop, at, visit: { n } });

describe("the shopper's visits in the database", () => {
  it("gives the latest visit to a shop, and nothing for a shop never visited", async () => {
    expect(
      await keep([
        row("shop.example", "2026-12-26T10:00:00Z", 1),
        row("shop.example", "2026-12-27T10:00:00Z", 2),
        row("other.example", "2026-12-28T10:00:00Z", 3),
      ]),
    ).toBe(3);
    expect(await latest("shop.example")).toEqual([{ visit: { n: 2 }, hidden: false }]);
    expect(await latest("nobody.example")).toEqual([]);
  });

  it("replaces a visit sent again, so a corrected verdict does not stay wrong", async () => {
    await keep([row("shop.example", "2026-12-26T10:00:00Z", 1)]);
    expect(await keep([row("shop.example", "2026-12-26T10:00:00Z", 9)])).toBe(1);
    expect(await latest("shop.example")).toEqual([{ visit: { n: 9 }, hidden: false }]);
    expect((await rows("SELECT 1 FROM public.shop_visits")).length).toBe(1);
  });

  it("says a shop asked to be left out, and shows none of its visits", async () => {
    await keep([row("shop.example", "2026-12-26T10:00:00Z", 1)]);
    await db.query("INSERT INTO public.hidden_shops (shop, why) VALUES ('shop.example', 'asked')");
    expect(await latest("shop.example")).toEqual([{ visit: null, hidden: true }]);
  });

  it("lists the latest visit to every shop but one that asked to be left out", async () => {
    await keep([
      row("b.example", "2026-12-26T10:00:00Z", 1),
      row("b.example", "2026-12-27T10:00:00Z", 2),
      row("a.example", "2026-12-26T10:00:00Z", 3),
      row("c.example", "2026-12-26T10:00:00Z", 4),
    ]);
    await db.query("INSERT INTO public.hidden_shops (shop, why) VALUES ('c.example', 'asked')");
    expect(await rows("SELECT * FROM public.shop_visits_latest()")).toEqual([
      { visit: { n: 3 } },
      { visit: { n: 2 } },
    ]);
  });

  it("is closed to everybody but the service", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SAVEPOINT s; SET LOCAL ROLE ${role};`);
      await expect(db.query("SELECT * FROM public.shop_visits")).rejects.toThrow(
        /permission denied/,
      );
      await db.exec("ROLLBACK TO s;");
      await db.exec(`SET LOCAL ROLE ${role};`);
      await expect(db.query("SELECT * FROM public.shop_visit('shop.example')")).rejects.toThrow(
        /permission denied/,
      );
      await db.exec("ROLLBACK TO s; SET LOCAL ROLE service_role;");
    }
  });
});
