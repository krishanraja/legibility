import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS_DIR, migratedDatabase } from "./supabase-stub";
import { sampleRead } from "../worker-response";

const file = "20261222200000_cache_sources.sql";
const requested = "https://catalogue.example/item/moved";
const finalUrl = "https://www.catalogue.example/item/kettle";
const key = "url:" + requested;
const prior = (ms: number) => new Date(Date.now() - ms).toISOString();
const stamp = (ms = 30000) => {
  const {
    product,
    legibility_id,
    confidence,
    field_confidence,
    method,
    as_of,
    calibration_version,
    cached,
  } = sampleRead({ url: requested }, { at: prior(ms), price: 48 });
  return {
    product,
    legibility_id,
    confidence,
    field_confidence,
    method,
    as_of,
    calibration_version,
    cached,
    history: false,
    source_url: finalUrl,
  };
};
const hit = (q: ReturnType<typeof stamp>) => ({
  ...q,
  cached: true,
  method: "cache",
  source_url: null,
});
const id = stamp().legibility_id;
const clear = { state: "clear", legibility_id: null };
const ready = { state: "ready", legibility_id: id, source_url: finalUrl };
const refused = { state: "unconfirmed", legibility_id: null };
const takedown = { state: "takedown", legibility_id: null };
let db: PGlite;
async function save(q: ReturnType<typeof stamp>) {
  await db.query(
    `INSERT INTO public.product_cache (cache_key,url,product,confidence,field_confidence,calibration_version,legibility_id,method,fetched_at,expires_at)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()+interval '7 days')
  ON CONFLICT(cache_key) DO UPDATE SET product=excluded.product, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at`,
    [
      key,
      requested,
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
async function probe(q: unknown, lookup = key) {
  const r = await db.query<{ result: unknown }>(
    "select public.verify_product_source($1,$2) result",
    [lookup, q === null ? null : JSON.stringify(q)],
  );
  return r.rows[0].result;
}
const active = async () =>
  (
    await db.query<{ active: boolean }>(
      "select expires_at>clock_timestamp() active from public.product_cache where cache_key=$1",
      [key],
    )
  ).rows[0].active;
const count = async () =>
  (
    await db.query<{ n: number }>(
      "select count(*)::integer n from legibility_cache_private.url_sources",
    )
  ).rows[0].n;
beforeAll(async () => {
  db = await migratedDatabase();
  await db.exec(readFileSync(resolve(MIGRATIONS_DIR, file), "utf8"));
}, 60000);
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
afterAll(async () => db?.close());
describe("worker citation lost on a cache hit", () => {
  it("binds only the exact validated miss and rechecks the destination on every path", async () => {
    const q = stamp();
    expect(await probe(null)).toEqual(clear);
    await save(q);
    expect(await probe(hit(q))).toEqual(refused);
    expect(await probe({ ...q, history: true })).toEqual(refused);
    expect(await probe(q)).toEqual(ready);
    expect(await probe(null)).toEqual({ ...clear, source_url: finalUrl });
    expect(await probe({ ...q, history: true })).toEqual(ready);
    expect(await probe(hit(q))).toEqual(ready);
    expect(await probe(hit(q))).toEqual(ready);
    await db.query(
      `insert into public.product_cache(cache_key,product,confidence,method,expires_at,takedown) values($1,'{}',0,'cache',now()-interval '1 day',true)`,
      ["url:" + finalUrl],
    );
    for (const action of [null, q, hit(q), { ...q, history: true }, { ...hit(q), history: true }])
      expect(await probe(action)).toEqual(takedown);
  });
  it.each([true, false])(
    "remembers a known destination when its restriction predates purge = %s",
    async (before) => {
      const q = stamp();
      await save(q);
      await probe(q);
      const mark = () =>
        db.query(
          `insert into public.product_cache(cache_key,product,confidence,method,expires_at,takedown) values($1,'{}',0,'cache',now()-interval '1 day',true)`,
          ["url:" + finalUrl],
        );
      if (before) await mark();
      await db.query(
        "update public.product_cache set expires_at=now()-interval '1 second' where cache_key=$1",
        [key],
      );
      await db.exec("select public.purge_product_cache()");
      if (!before) {
        expect(await probe(null)).toEqual(clear);
        await mark();
      }
      for (let i = 0; i < 2; i++) expect(await probe(null)).toEqual(takedown);
      await db.exec("RESET ROLE");
      expect(await count()).toEqual(0);
      expect(
        (
          await db.query(
            "select octet_length(key_digest) k,octet_length(destination_digest) d from legibility_cache_private.url_redirects",
          )
        ).rows,
      ).toEqual([{ k: 32, d: 32 }]);
    },
  );
  it("retires a previous alias when a confirmed newer source serves the requested URL directly", async () => {
    const q = stamp();
    await save(q);
    await probe(q);
    const current = { ...stamp(1000), source_url: requested };
    await save(current);
    expect(await probe(current)).toEqual({ ...ready, source_url: requested });
    await db.query(
      `insert into public.product_cache(cache_key,product,confidence,method,expires_at,takedown) values($1,'{}',0,'cache',now()-interval '1 day',true)`,
      ["url:" + finalUrl],
    );
    expect(await probe(null)).toEqual({ ...clear, source_url: requested });
    await db.exec("RESET ROLE");
    expect(
      (await db.query("select * from legibility_cache_private.url_redirects")).rows,
    ).toHaveLength(0);
  });
  it("denies a direct withdrawal too, removes the citation and never clears the marker", async () => {
    const q = stamp();
    await save(q);
    await probe(q);
    await db.query("update public.product_cache set takedown=true where cache_key=$1", [key]);
    await save(stamp(1000));
    expect(await probe(null)).toEqual(takedown);
    expect(await probe(hit(q))).toEqual(takedown);
    await db.exec("RESET ROLE");
    expect(await count()).toEqual(0);
  });
  it("discards old permission on write, change or purge, and never deletes the opaque ID", async () => {
    const q = stamp(60000),
      newer = stamp(2000);
    await save(q);
    await probe(q);
    await save(newer);
    expect(await probe(null)).toEqual(clear);
    expect(await probe(hit(newer))).toEqual(refused);
    expect(await probe(newer)).toEqual(ready);
    await db.query(
      'update public.product_cache set product=product || \'{"sku":"different"}\'::jsonb where cache_key=$1',
      [key],
    );
    expect(await probe(null)).toEqual(clear);
    await save(newer);
    expect(await probe({ ...newer, history: true })).toEqual(refused);
    expect(await probe(newer)).toEqual(ready);
    await db.query("delete from public.product_cache where cache_key=$1", [key]);
    await db.exec("RESET ROLE");
    expect(await count()).toEqual(0);
    expect(
      (await db.query("select legibility_id from legibility_cache_private.identities")).rows,
    ).toEqual([{ legibility_id: id }]);
  });
  it("does not assign a current source from a losing write with identical facts", async () => {
    const q = stamp(60000),
      newer = stamp(3000);
    await save(q);
    await save(newer);
    expect(await probe(q)).toEqual(ready);
    expect(await probe(hit(newer))).toEqual(refused);
    expect(await probe(newer)).toEqual(ready);
    expect(await probe({ ...q, history: true })).toEqual(refused);
    expect(await probe(hit(newer))).toEqual(ready);
  });
  it("cannot bind unverified input, forge a cache citation or overwrite another destination", async () => {
    const q = stamp();
    await save(q);
    for (const invalid of [
      null,
      42,
      "ftp://shop.example",
      "https://user:@shop.example/item",
      "https://invalid/#secret",
      "https://one page/",
      "x".repeat(5000),
    ]) {
      expect(await probe({ ...q, source_url: invalid })).toEqual(refused);
    }
    expect(await probe({ ...q, history: "false" })).toEqual(refused);
    expect(await probe({ ...q, product: { ...q.product, sku: "unrelated" } })).toEqual(refused);
    expect(await probe(q, "gtin:8076800195057")).toEqual(refused);
    expect(await probe({ ...hit(q), source_url: requested })).toEqual(refused);
    expect(await probe(q)).toEqual(ready);
    expect(await probe({ ...q, source_url: requested, history: true })).toEqual(refused);
    expect(await probe(hit(q))).toEqual(ready);
    expect(await probe({ ...q, source_url: requested })).toEqual(refused);
    expect(await probe(hit(q))).toEqual(refused);
    expect(await probe(q)).toEqual(refused);
  });
  it("gives a just-written observation time to arrive and recovers a stranded hit after 90 seconds", async () => {
    const old = stamp(120000);
    await save(old);
    expect(await probe(null)).toEqual(clear);
    expect(await probe({ ...hit(old), history: true })).toEqual(refused);
    expect(await active()).toBe(true);
    expect(await probe(hit(old))).toEqual(refused);
    expect(await active()).toBe(false);
    const q = stamp(2000);
    await save(q);
    expect(await probe(hit(q))).toEqual(refused);
    expect(await active()).toBe(true);
    expect(await probe(q)).toEqual(ready);
    expect(await probe(hit(q))).toEqual(ready);
  });
  it("does not grant direct table access or execution to a browser", async () => {
    await db.exec("RESET ROLE");
    for (const role of ["anon", "authenticated", "service_role"]) {
      const permissions = (
        await db.query(
          `select has_table_privilege($1,'legibility_cache_private.url_sources','select,insert,update,delete') can_access,
   has_table_privilege($1,'legibility_cache_private.url_redirects','select,insert,update,delete') redirect_access,
   has_function_privilege($1,'public.verify_product_source(text,jsonb)','EXECUTE') can_verify`,
          [role],
        )
      ).rows[0];
      expect(permissions).toEqual({
        can_access: false,
        redirect_access: false,
        can_verify: role === "service_role",
      });
    }
  });
});
