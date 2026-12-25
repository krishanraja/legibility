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
const rows = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
async function refused(work: () => Promise<unknown>, why: RegExp) {
  await db.exec("SAVEPOINT guard");
  await expect(work()).rejects.toThrow(why);
  await db.exec("ROLLBACK TO guard");
}

const id = (n: number) => String(n).padStart(22, "a");
const seal = (n: number, extra: { stamp?: string; at?: string; kind?: string } = {}) => {
  const statement = `{"n":${n}}`;
  return db.query(
    `INSERT INTO public.page_seals (id, kind, user_id, page, statement, sha256, stamp, stamped_at)
     VALUES ($1, $2, $3, 'https://shop.example/lamp', $4, $5, $6, $7)`,
    [id(n), extra.kind ?? "read", user, statement, sha(statement), extra.stamp, extra.at],
  );
};

const words = JSON.stringify(["was £80", "ends tonight"]);
const lamp = (price: number, claims?: string, status = 200) =>
  JSON.stringify({
    url: "https://shop.example/lamp",
    status,
    price,
    ...(claims ? { claims } : {}),
  });
/** The columns the app writes beside a line, and the line itself. */
const beside = (line: string) => ({
  status: JSON.parse(line).status,
  claims: JSON.parse(line).claims,
});
const keep = async (day: string, seal: string, before: string | null, line = lamp(60)) => {
  const [row] = await rows<{ state: string }>(
    `SELECT public.keep_day($1, $2, $3, 'list', 'stamp', '2026-12-25T06:00:00Z', $4, $5) AS state`,
    [
      day,
      seal,
      before,
      JSON.stringify([
        { n: 0, page: "shop.example/terms", shop: "shop.example", kind: "terms", line: "{}" },
        {
          n: 1,
          page: "shop.example/lamp",
          shop: "shop.example",
          kind: "product",
          ...beside(line),
          line,
        },
        {
          n: 2,
          page: "shop.example/lamp",
          shop: "shop.example",
          kind: "product",
          status: 200,
          line: lamp(99),
        },
      ]),
      JSON.stringify([{ id: sha(words), words }]),
    ],
  );
  return row.state;
};

describe("sealed statements", () => {
  it("refuses a fingerprint that is not the statement's own", async () => {
    await refused(
      () =>
        db.query(
          `INSERT INTO public.page_seals (id, kind, page, statement, sha256)
           VALUES ($1, 'page', 'p', 'one text', $2)`,
          [id(1), sha("another text")],
        ),
      /page_seals_check|violates check/,
    );
  });

  it("covers the waiting reads with one stamped list, once, and leaves stamped pages alone", async () => {
    await seal(1);
    await seal(2);
    await seal(3, { kind: "page", stamp: "own", at: "2026-12-25T06:00:00Z" });
    const [{ list }] = await rows<{ list: string }>("SELECT public.open_seal_list() AS list");
    expect(list.trim().split("\n").sort()).toEqual([sha('{"n":1}'), sha('{"n":2}')].sort());
    const close = () =>
      rows<{ n: number }>("SELECT public.close_seal_list($1, 'tsr', now()) AS n", [list]);
    expect((await close())[0].n).toBe(2);
    expect((await rows<{ list: null }>("SELECT public.open_seal_list() AS list"))[0].list).toBe(
      null,
    );
    expect(await rows("SELECT id FROM public.page_seals WHERE list_id IS NULL")).toEqual([
      { id: id(3) },
    ]);
  });

  it("never changes a statement, a stamp or a list", async () => {
    await seal(1);
    await seal(3, { kind: "page", stamp: "own", at: "2026-12-25T06:00:00Z" });
    await refused(
      () => db.query("UPDATE public.page_seals SET page = 'other' WHERE id = $1", [id(1)]),
      /never changed/,
    );
    await refused(
      () => db.query("UPDATE public.page_seals SET stamp = 'new' WHERE id = $1", [id(3)]),
      /never changed/,
    );
    await rows("SELECT public.close_seal_list($1, 'tsr', now())", [sha('{"n":1}') + "\n"]);
    await refused(() => db.query("UPDATE public.seal_lists SET stamp = 'new'"), /never changed/);
  });

  it("keeps the seal and drops only the link when an account is deleted", async () => {
    await db.exec("RESET ROLE");
    const gone = await makeAccount(db);
    await db.query(
      `INSERT INTO public.page_seals (id, kind, user_id, page, statement, sha256, stamp, stamped_at)
       VALUES ($1, 'page', $2, 'p', 'text', $3, 'own', now())`,
      [id(9), gone, sha("text")],
    );
    await db.query("DELETE FROM auth.users WHERE id = $1", [gone]);
    expect(await rows("SELECT user_id, statement FROM public.page_seals")).toEqual([
      { user_id: null, statement: "text" },
    ]);
  });
});

describe("the record's days", () => {
  it("keeps a day once and refuses a day that does not follow the last seal", async () => {
    expect(await keep("2026-12-25", "seal one", null)).toBe("kept");
    expect(await keep("2026-12-25", "seal one", null)).toBe("already");
    expect(await keep("2026-12-25", "seal changed", null)).toBe("out_of_order");
    expect(await keep("2026-12-26", "seal two", null)).toBe("out_of_order");
    expect(await keep("2026-12-27", "seal three", sha("something else"))).toBe("out_of_order");
    expect(await keep("2026-12-26", "seal two", sha("seal one"))).toBe("kept");
    expect(await keep("2026-12-24", "seal zero", sha("seal two"))).toBe("out_of_order");
    expect(await rows("SELECT count(*)::int AS n FROM public.kept_rows")).toEqual([{ n: 6 }]);
  });

  it("gives one product line a day with its sale words, and the proof behind it", async () => {
    await keep("2026-12-25", "seal one", null, lamp(60, sha(words)));
    await keep("2026-12-26", "seal two", sha("seal one"));
    const kept = await rows<{ line: string; sale: string | null; sealed: boolean }>(
      "SELECT line, sale, sealed FROM public.kept_page('shop.example/lamp')",
    );
    expect(kept.map((r) => [JSON.parse(r.line).price, r.sale, r.sealed])).toEqual([
      [60, words, true],
      [60, null, true],
    ]);
    const proof = await rows<{ n: number; words: string[]; seal: string }>(
      "SELECT n, words, seal FROM public.kept_proof('shop.example/lamp', '2026-12-25', NULL)",
    );
    expect(proof).toEqual([{ n: 1, words: [words], seal: "seal one" }]);
    expect(
      await rows("SELECT n FROM public.kept_proof('shop.example/lamp', NULL, NULL)"),
    ).toHaveLength(2);
  });

  it("offers no proof for a day with no list of pages or no outside stamp", async () => {
    await db.query("INSERT INTO public.kept_days (day, seal) VALUES ('2026-12-25', 's')");
    await db.query(
      `INSERT INTO public.kept_rows (day, n, page, shop, kind, status, line)
       VALUES ('2026-12-25', 0, 'shop.example/lamp', 'shop.example', 'product', 200, $1)`,
      [lamp(60)],
    );
    expect(await rows("SELECT sealed FROM public.kept_page('shop.example/lamp')")).toEqual([
      { sealed: false },
    ]);
    expect(await rows("SELECT * FROM public.kept_proof('shop.example/lamp', NULL, NULL)")).toEqual(
      [],
    );
  });

  it("does not hold a day the shop did not answer", async () => {
    await db.query("INSERT INTO public.kept_days (day, seal) VALUES ('2026-12-25', 's')");
    await db.query(
      `INSERT INTO public.kept_rows (day, n, page, shop, kind, status, line)
       VALUES ('2026-12-25', 0, 'shop.example/lamp', 'shop.example', 'product', 403, $1)`,
      [lamp(60, undefined, 403)],
    );
    expect(await rows("SELECT * FROM public.kept_page('shop.example/lamp')")).toEqual([]);
    expect(await rows("SELECT * FROM public.kept_proof('shop.example/lamp', NULL, NULL)")).toEqual(
      [],
    );
  });

  it("shows nothing for a shop that asked us to stop", async () => {
    await keep("2026-12-25", "seal one", null);
    await rows("INSERT INTO public.hidden_shops (shop, why) VALUES ('shop.example', 'asked')");
    expect(await rows("SELECT * FROM public.kept_page('shop.example/lamp')")).toEqual([]);
    expect(await rows("SELECT * FROM public.kept_proof('shop.example/lamp', NULL, NULL)")).toEqual(
      [],
    );
  });

  it("never changes a kept day or a kept line", async () => {
    await keep("2026-12-25", "seal one", null);
    await refused(() => db.query("UPDATE public.kept_days SET seal = 'x'"), /never changed/);
    await refused(() => db.query("UPDATE public.kept_rows SET line = 'x'"), /never changed/);
  });

  it("reads a line that the database would not read as JSON", async () => {
    const odd = '{"url":"https://shop.example/lamp","status":200,"name":"Lamp \\ud83d \\u0000"}';
    expect(await keep("2026-12-25", "seal one", null, odd)).toBe("kept");
    expect(await rows("SELECT line FROM public.kept_page('shop.example/lamp')")).toEqual([
      { line: odd },
    ]);
    expect(
      await rows("SELECT line FROM public.kept_proof('shop.example/lamp', NULL, NULL)"),
    ).toEqual([{ line: odd }]);
  });

  const ask = (page: string, days = 0, caller = "digest") =>
    rows(`SELECT public.note_sale_check($1, 'https://' || $1, $2, 'rest', 'agent', $3)`, [
      page,
      days,
      caller,
    ]);

  it("lists a page we do not hold, at a shop we read, until a day holds it", async () => {
    await keep("2026-12-25", "seal one", null);
    await ask("shop.example/vase");
    await ask("shop.example/vase");
    await ask("other.example/vase");
    await ask("shop.example/" + "v".repeat(2000));
    await ask("shop.example/lamp", 1);
    expect(await rows("SELECT page, times FROM public.asked_pages")).toEqual([
      { page: "shop.example/vase", times: 2 },
    ]);
    expect(
      await rows("SELECT max(length(page)) AS longest, count(*)::int AS n FROM public.sale_checks"),
    ).toEqual([{ longest: 300, n: 5 }]);
    const vase = lamp(20).replace("lamp", "vase");
    await db.query("UPDATE public.asked_pages SET page = 'shop.example/lamp'");
    expect(await keep("2026-12-26", "seal two", sha("seal one"), vase)).toBe("kept");
    expect(await rows("SELECT page FROM public.asked_pages")).toEqual([]);
  });

  it("writes at most a thousand lines a day for one caller", async () => {
    await db.exec(`INSERT INTO public.sale_checks (page, days_held, route, caller)
      SELECT 'p', 0, 'rest', 'busy' FROM generate_series(1, 1000)`);
    await ask("shop.example/lamp", 1, "busy");
    await ask("shop.example/lamp", 1, "quiet");
    expect(
      await rows(
        "SELECT caller, count(*)::int AS n FROM public.sale_checks GROUP BY caller ORDER BY caller",
      ),
    ).toEqual([
      { caller: "busy", n: 1000 },
      { caller: "quiet", n: 1 },
    ]);
  });

  it("forgets old questions when a new day is kept", async () => {
    await db.exec(`INSERT INTO public.sale_checks (page, days_held, route, asked_at) VALUES
        ('old', 0, 'rest', now() - interval '91 days'), ('new', 0, 'rest', now());
      INSERT INTO public.asked_pages (page, url, last_asked) VALUES
        ('old', 'https://old', now() - interval '31 days'), ('new', 'https://new', now());`);
    await keep("2026-12-25", "seal one", null);
    expect(await rows("SELECT page FROM public.sale_checks")).toEqual([{ page: "new" }]);
    expect(await rows("SELECT page FROM public.asked_pages")).toEqual([{ page: "new" }]);
  });
});

describe("who can reach it", () => {
  it.each(["anon", "authenticated"])("%s reaches no table and no function", async (role) => {
    await db.exec(`SET LOCAL ROLE ${role}`);
    for (const table of [
      "seal_lists",
      "page_seals",
      "kept_days",
      "kept_rows",
      "kept_words",
      "hidden_shops",
      "asked_pages",
      "sale_checks",
      "sealed_orders",
    ])
      await refused(() => db.query(`SELECT * FROM public.${table}`), /permission denied/);
    for (const call of [
      "kept_page('x')",
      "kept_proof('x', NULL, NULL)",
      "open_seal_list()",
      "close_seal_list('x', 'x', now())",
      "note_sale_check('x', 'x', 0, 'rest', NULL, NULL)",
      "keep_day('2026-12-25', 'x', NULL, NULL, NULL, NULL, '[]', '[]')",
    ])
      await refused(() => db.query(`SELECT * FROM public.${call}`), /permission denied/);
  });
});
