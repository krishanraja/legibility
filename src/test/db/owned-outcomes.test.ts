import { afterAll, beforeAll, beforeEach, describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { migratedDatabase, makeAccount, makeKey } from "./supabase-stub";

let db: PGlite, owner: string, key: string, other: string, request: string;
const id = "lg_" + "a".repeat(27);
const second = "lg_" + "b".repeat(27);
const query = (sql: string, params: unknown[] = []) => db.query(sql, params);
const actor = async (role: "service_role" | "authenticated" | "anon", account = "") => {
  await db.exec("reset role; set role " + role);
  await query("select set_config('request.jwt.claim.sub',$1,false)", [account]);
};
async function usage(
  req: string,
  meta: object = { legibility_id: id },
  route = "/api/v1/read_product",
) {
  await query(
    "insert into public.usage_events(user_id, api_key_id,tool,endpoint,request_id,status,billable,product_returned,confidence,calibration_version,meta) values($1,$2,'read_product',$3,$4,200,true,true,0.95,'cal-qa-1',$5::jsonb)",
    [owner, key, route, req, JSON.stringify(meta)],
  );
}
const direct = (
  user: string,
  req: string | null,
  product: string | null = null,
  outcome = "purchased",
) =>
  query(
    "insert into public.outcome_reports(user_id,request_id,legibility_id,outcome) values($1,$2,$3,$4) returning id",
    [user, req, product, outcome],
  );
const submit = (
  req: string | null,
  product: string | null = null,
  outcome = "purchased",
  price: number | null = null,
  currency: string | null = null,
  note: string | null = null,
) =>
  query("select public.record_read_outcome($1,$2,$3,$4,$5,$6,$7,$8) as state", [
    owner,
    key,
    req,
    product,
    outcome,
    price,
    currency,
    note,
  ]).then((r) => (r.rows[0] as { state: string }).state);
const count = async () =>
  Number(
    (
      await query("select count(*) n from public.outcome_reports where user_id=$1", [owner])
    ).rows.map((row) => (row as { n: string }).n)[0],
  );
beforeAll(async () => {
  db = await migratedDatabase();
}, 60_000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("reset role");
  owner = await makeAccount(db);
  key = await makeKey(db, owner);
  other = await makeAccount(db);
  request = "req_" + randomUUID();
  await usage(request);
});
describe("outcome evidence", () => {
  it("binds both intake paths to one owned report and never trusts a supplied usage id", async () => {
    await actor("authenticated", other);
    await expect(direct(other, request)).rejects.toThrow();
    await expect(direct(owner, request)).rejects.toThrow();
    await expect(submit(request)).rejects.toThrow(/permission denied/i);
    await actor("authenticated", owner);
    await expect(direct(owner, "req_unknown")).rejects.toThrow();
    await query(
      "insert into public.outcome_reports(user_id,request_id,usage_id,outcome,created_at) values($1,$2,0,'purchased','2099-01-01')",
      [owner, request],
    );
    const row = await query(
      "select u.id=o.usage_id as valid, o.created_at<=now() as stamped, o.legibility_id from public.outcome_reports o join public.usage_events u on o.request_id=u.request_id where o.user_id=$1",
      [owner],
    );
    expect(row.rows).toEqual([{ valid: true, stamped: true, legibility_id: id }]);
    await expect(direct(owner, request)).rejects.toThrow();
    await expect(direct(owner, null, id)).rejects.toThrow();
    await actor("service_role");
    expect(await submit(request)).toBe("received");
    expect(await submit(request, null, "wrong_product")).toBe("conflict");
    expect(await count()).toBe(1);
  });
  it("refuses cross-account, missing, stale-key and mismatched selector claims even with service authority", async () => {
    const otherKey = await makeKey(db, other);
    await actor("service_role");
    await expect(direct(other, request)).rejects.toThrow();
    expect(await submit("req_missing", id)).toBe("unmatched");
    expect(await submit(request, second)).toBe("unmatched");
    expect(await submit(null, null)).toBe("unmatched");
    const original = key;
    key = otherKey;
    expect(await submit(request)).toBe("revoked");
    key = original;
    await query("update public.api_keys set revoked_at=now() where id=$1", [key]);
    expect(await submit(request)).toBe("revoked");
    expect(await count()).toBe(0);
  });
  it("accepts either unambiguous selector, requires both to refer to the same comparison child", async () => {
    const a = "req_" + randomUUID(),
      b = "req_" + randomUUID();
    await usage(
      a,
      {
        legibility_id: id,
        reads: [
          { request_id: a, legibility_id: id },
          { request_id: b, legibility_id: second },
        ],
      },
      "/api/v1/compare_products",
    );
    await actor("service_role");
    expect(await submit(null, id)).toBe("unmatched");
    expect(await submit(a, second)).toBe("unmatched");
    expect(await submit(b, id)).toBe("unmatched");
    expect(await submit(a, id)).toBe("received");
    expect(await submit(null, second, "price_matched", 19.5, "GBP")).toBe("received");
    expect(await submit(b, second, "price_matched", 19.5, "GBP")).toBe("received");
    expect(await submit(b, second, "price_matched", 29.5, "GBP")).toBe("conflict");
    expect(await count()).toBe(2);
  });
  it("rejects unsuccessful, unsupported, future and weak reads, and a forged nested item on a single response", async () => {
    await actor("service_role");
    for (const [field, value] of [
      ["status", "503"],
      ["endpoint", "'/testbench'"],
      ["confidence", "0.69999"],
      ["product_returned", "false"],
      ["created_at", "now()+interval '1 day'"],
      ["api_key_id", "null"],
    ]) {
      const req = "req_" + randomUUID();
      await usage(req);
      await query(
        "update public.usage_events set " +
          field +
          "=" +
          value +
          " where user_id=$1 and request_id=$2",
        [owner, req],
      );
      expect(await submit(req)).toBe("unmatched");
    }
    const nested = "req_" + randomUUID();
    await usage("req_" + randomUUID(), { reads: [{ request_id: nested, legibility_id: second }] });
    expect(await submit(nested)).toBe("unmatched");
    expect(await count()).toBe(0);
  });
  it("permits a historical trusted read without a delivery ID and rejects ambiguous IDs", async () => {
    const req = "req-victim-" + randomUUID();
    await usage(req, {});
    await query("update usage_events set billable=false where request_id=$1", [req]);
    await actor("authenticated", owner);
    await expect(direct(owner, req)).resolves.toBeDefined();
    await actor("service_role");
    await usage(request);
    expect(await submit(request, id)).toBe("unmatched");
  });
  it("rejects malformed amounts, potentially private notes and unattributed reports at both boundaries", async () => {
    await actor("authenticated", owner);
    for (const [price, currency, note] of [
      [-1, "GBP", null],
      [null, "GBP", null],
      [25, null, null],
      [5, "ab", null],
      ["NaN", "USD", null],
      [null, null, "x".repeat(501)],
      [null, null, ["synthetic", "example.invalid"].join("@")],
      [null, null, "lgk_" + "x".repeat(32)],
    ]) {
      await expect(
        query(
          "insert into public.outcome_reports(user_id,request_id,outcome,observed_price,observed_currency,note) values($1,$2,'other',$3,$4,$5)",
          [owner, request, price, currency, note],
        ),
      ).rejects.toThrow();
    }
    await actor("anon");
    await expect(direct(owner, request)).rejects.toThrow();
    await expect(submit(request)).rejects.toThrow();
    await actor("service_role");
    expect(await count()).toBe(0);
    expect(await submit(request, id, "out_of_stock", 0, "USD", "Listed at zero")).toBe("received");
  });
});
