import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS_DIR, makeAccount, migratedDatabase } from "./supabase-stub";

const file = "20261222140000_cache_identity.sql";
const migration = readFileSync(resolve(MIGRATIONS_DIR, file), "utf8");
const url = "https://catalogue.example/item/kettle?variant=blue";
const key = "url:" + url;
const minted = (letter: string) => "lg_" + letter.repeat(27);
const blocked = "url:https://catalogue.example/removed";
const previous = "url:https://catalogue.example/existing";
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

function observation(id = minted("a"), as_of = at(-30_000), amount = 48) {
  return {
    product: {
      url,
      title: "Rook enamel kettle",
      sku: "KET-15",
      price: { low: amount, high: amount, currency: "GBP", n_sources: 1, as_of },
    },
    legibility_id: id,
    as_of,
    confidence: 1,
    cached: false,
    method: "jsonld",
    calibration_version: "iso-63-2026-07-05",
    field_confidence: { title: 0.92, sku: 0.92, priceLow: 0.92, priceHigh: 0.92, currency: 0.92 },
  };
}

let db: PGlite;
// Match the worker's INSERT and ON CONFLICT column list, which omits takedown.
async function save(q: ReturnType<typeof observation>, cacheKey = key) {
  await db.query(
    `INSERT INTO public.product_cache
      (cache_key,url,gtin,product,confidence,field_confidence,calibration_version,
       legibility_id,method,fetched_at,expires_at)
     VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()+interval '7 days')
     ON CONFLICT (cache_key) DO UPDATE SET
       url=excluded.url, gtin=excluded.gtin, product=excluded.product,
       confidence=excluded.confidence, field_confidence=excluded.field_confidence,
       calibration_version=excluded.calibration_version, legibility_id=excluded.legibility_id,
       method=excluded.method, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at`,
    [
      cacheKey,
      q.product.url,
      JSON.stringify(q.product),
      q.confidence,
      JSON.stringify(q.field_confidence),
      q.calibration_version,
      q.legibility_id,
      q.method,
      q.as_of,
    ],
  );
}
const ready = { state: "ready", legibility_id: minted("a") };
const refused = { state: "unconfirmed", legibility_id: null };
const takedown = { state: "takedown", legibility_id: null };
const clear = { state: "clear", legibility_id: null };
async function verify(snapshot: unknown, cacheKey = key) {
  const { rows } = await db.query<{ result: unknown }>(
    "SELECT public.verify_product_cache($1,$2) AS result",
    [cacheKey, snapshot === null ? null : JSON.stringify(snapshot)],
  );
  return rows[0].result;
}
const inventory = async () =>
  (await db.query("SELECT * FROM public.product_cache ORDER BY cache_key")).rows;
let before: unknown;

beforeAll(async () => {
  // Upgrade an existing database containing a valid ID, an unrecognised ID,
  // and a marker that still has its payload. Reapplying changes none of them.
  db = await migratedDatabase(undefined, { exclude: [file, "20261222200000_cache_sources.sql"] });
  await save(observation(minted("p")), previous);
  await save(observation("legacy"), "url:https://catalogue.example/legacy");
  await save(observation(minted("x")), blocked);
  await db.query(
    "UPDATE public.product_cache SET takedown=true, expires_at=now()-interval '1 day' WHERE cache_key=$1",
    [blocked],
  );
  before = await inventory();
  await db.exec(migration);
  await db.exec(migration);
}, 60_000);
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
afterAll(async () => db?.close());

describe("quote lifetime and opaque identity", () => {
  it("leaves the existing rows intact and retains only a digest and opaque ID", async () => {
    expect(await inventory()).toEqual(before);
    await db.exec("RESET ROLE");
    const { rows } = await db.query(
      `SELECT octet_length(key_digest) AS bytes, legibility_id,
       key_digest=sha256(convert_to($1,'UTF8')) AS matches,
       (SELECT count(*)::int FROM jsonb_object_keys(to_jsonb(i))) AS fields
       FROM legibility_cache_private.identities i`,
      [previous],
    );
    expect(rows).toEqual([{ bytes: 32, legibility_id: minted("p"), matches: true, fields: 2 }]);
  });
  it("keeps the takedown and clears its owner when the account is deleted", async () => {
    await db.exec("RESET ROLE");
    const account = await makeAccount(db);
    await db.query(
      `INSERT INTO public.product_cache(cache_key,product,confidence,method,expires_at,takedown,created_by)
       VALUES ($1,'{}'::jsonb,0,'jsonld',now(),true,$2)`,
      [key, account],
    );
    await db.query("DELETE FROM auth.users WHERE id=$1", [account]);
    expect(
      (
        await db.query("SELECT created_by,takedown FROM public.product_cache WHERE cache_key=$1", [
          key,
        ])
      ).rows,
    ).toEqual([{ created_by: null, takedown: true }]);
  });
  it("uses the winning opaque ID for both fresh observations and rejects a wrong cache ID", async () => {
    const winner = observation(minted("a"), at(-60000));
    const loser = observation(minted("b"));
    await save(winner);
    await save(loser);
    expect(await verify(winner)).toEqual(ready);
    expect(await verify(loser)).toEqual(ready);
    const cached = { ...loser, cached: true, method: "cache" };
    expect(await verify(cached)).toEqual(refused);
    expect(await verify({ ...cached, legibility_id: winner.legibility_id })).toEqual(ready);
    expect(await verify({ ...winner, cached: true, method: "cache" })).toEqual(refused);
    expect(await verify({ ...loser, legibility_id: minted("p") })).toEqual(refused);
  });
  it("cannot replace a newer quote with a late write or release different facts", async () => {
    const current = observation();
    const late = observation(minted("b"), at(-60000), 99);
    await save(current);
    await save(late);
    expect(await verify(current)).toEqual(ready);
    expect(await verify(late)).toEqual(refused);
    expect(await verify({ ...current, product: { ...current.product, sku: "KET-20" } })).toEqual(
      refused,
    );
  });
  it("purges the entire expired quote, then restores its ID without retaining the URL", async () => {
    const first = observation();
    await save(first);
    await db.query(
      "UPDATE public.product_cache SET expires_at=now()-interval '1 second' WHERE cache_key=$1",
      [key],
    );
    expect(await verify(first)).toEqual(refused);
    // Only the scheduler owner can inspect the job definition.
    await db.exec("RESET ROLE");
    const { rows } = await db.query<{ command: string }>(
      "SELECT command FROM cron.job WHERE jobname='legibility-cache-purge'",
    );
    expect(rows).toEqual([{ command: "select public.purge_product_cache()" }]);
    await db.exec("SET LOCAL ROLE service_role");
    await db.exec(rows[0].command);
    expect(
      (await db.query("SELECT * FROM public.product_cache WHERE cache_key=$1", [key])).rows,
    ).toEqual([]);
    expect(await verify(first)).toEqual(refused);
    const renewed = observation(minted("r"), at(-5000), 55);
    await save(renewed);
    expect(await verify(renewed)).toEqual(ready);
    expect(await verify(first)).toEqual(refused);
    expect(await verify(null, blocked)).toEqual(takedown);
  });
  it("never rebinds a used identity to a different key after expiry", async () => {
    await save(observation());
    await db.query("DELETE FROM public.product_cache WHERE cache_key=$1", [key]);
    await expect(save(observation(), key + "-another")).rejects.toMatchObject({ code: "23505" });
  });
  it("keeps a product variant separate without comparing the first visitor's tracking suffix", async () => {
    const clean = observation();
    const tracked = {
      ...clean,
      product: { ...clean.product, url: url + "&utm_source=synthetic#first" },
    };
    await save(tracked);
    expect(await verify({ ...clean, cached: true, method: "cache" })).toEqual(ready);
    expect(await verify(clean, key.replace("blue", "red"))).toEqual(refused);
    await expect(
      db.query("UPDATE public.product_cache SET cache_key=$1 WHERE cache_key=$2", [key + "x", key]),
    ).rejects.toMatchObject({ code: "23514" });
  });
});

describe("cache release check", () => {
  it("treats a missing cache row as a policy check only and fails closed on malformed keys", async () => {
    expect(await verify(null)).toEqual(clear);
    expect(await verify(null, previous)).toEqual(clear);
    expect(await verify(null, blocked)).toEqual(takedown);
    expect(await verify(observation())).toEqual(refused);
    for (const invalid of [
      "",
      "url:",
      "gtin:123",
      "name:search",
      "url:https://example.test/p#private",
    ]) {
      expect(await verify(null, invalid)).toEqual(refused);
    }
  });
  it("keeps a takedown empty through a late UPSERT, an attempted unflag and a purge", async () => {
    const q = observation();
    await save(q);
    await db.query("UPDATE public.product_cache SET takedown=true WHERE cache_key=$1", [key]);
    await save(observation(minted("b")));
    await db.query("UPDATE public.product_cache SET takedown=false WHERE cache_key=$1", [key]);
    await db.exec("SELECT public.purge_product_cache()");
    expect(await verify(q)).toEqual(takedown);
    expect(await verify(null)).toEqual(takedown);
    const { rows } =
      await db.query(`SELECT takedown,product,field_confidence,confidence::float AS score
      FROM public.product_cache WHERE takedown`);
    expect(rows).toEqual(
      Array(2).fill({ takedown: true, product: {}, field_confidence: {}, score: 0 }),
    );
  });
  it("rejects missing IDs, malformed or contradictory metadata and observation times", async () => {
    const q = observation();
    await save(q);
    for (const patch of [
      { legibility_id: null },
      { legibility_id: "invalid" },
      { cached: "false" },
      { confidence: 0.72 },
      { calibration_version: "different" },
      { method: "shopify" },
      { field_confidence: {} },
      { as_of: "today" },
      { as_of: "2026-02-31T00:00:00Z" },
      { as_of: at(5000) },
      { product: null },
      { product: { ...q.product, price: null } },
      { product: { ...q.product, price: { ...q.product.price, as_of: at(-60000) } } },
    ])
      expect(await verify({ ...q, ...patch })).toEqual(refused);
    for (const invalid of [{}, [], true, "missing"]) expect(await verify(invalid)).toEqual(refused);
    expect(await verify(q)).toEqual(ready);
  });
  it.each([-9 * 86400000, 86400000])(
    "refuses incoherent cache times even when expiry is in the future (%i ms)",
    async (delta) => {
      const q = observation(minted("a"), at(delta));
      await save(q);
      expect(await verify(q)).toEqual(refused);
    },
  );
  it("refuses a quote with no finite expiry", async () => {
    const q = observation();
    await save(q);
    await db.query("UPDATE public.product_cache SET expires_at='infinity' WHERE cache_key=$1", [
      key,
    ]);
    expect(await verify(q)).toEqual(refused);
  });
  it("rejects a stale price in a row with a current timestamp", async () => {
    const q = observation();
    q.product.price.as_of = at(-9 * 86400000);
    await save(q);
    expect(await verify(q)).toEqual(refused);
  });
  it("binds a price-free barcode to the actual GTIN", async () => {
    const gtin = "8076800195057";
    const q = {
      ...observation(),
      product: { title: "Spaghetti N° 5", gtin, url: null, price: null },
      method: "barcode",
      field_confidence: { title: 0.85, gtin: 0.85 },
    };
    const lookup = "gtin:" + gtin;
    await db.query(
      `INSERT INTO public.product_cache(cache_key,gtin,product,confidence,field_confidence,
      calibration_version,legibility_id,method,fetched_at,expires_at)
      VALUES($1,$2,$3,1,$4,$5,$6,'barcode',$7,now()+interval '7 days')`,
      [
        lookup,
        gtin,
        JSON.stringify(q.product),
        JSON.stringify(q.field_confidence),
        q.calibration_version,
        q.legibility_id,
        q.as_of,
      ],
    );
    expect(await verify(q, lookup)).toEqual(ready);
    await db.query("UPDATE public.product_cache SET gtin=NULL WHERE cache_key=$1", [lookup]);
    expect(await verify(q, lookup)).toEqual(refused);
  });
});

describe("private identity records", () => {
  it.each(["anon", "authenticated"])("denies %s the release RPC", async (role) => {
    await db.exec("SET LOCAL ROLE " + role);
    await expect(verify(null)).rejects.toMatchObject({ code: "42501" });
  });
  it.each(["anon", "authenticated", "service_role"])(
    "denies direct identity access to %s",
    async (role) => {
      await db.exec("SET LOCAL ROLE " + role);
      await expect(
        db.query("SELECT * FROM legibility_cache_private.identities"),
      ).rejects.toMatchObject({ code: "42501" });
    },
  );
});
