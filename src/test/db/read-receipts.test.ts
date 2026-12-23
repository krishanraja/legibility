import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAccount, makeKey, migratedDatabase } from "./supabase-stub";

let db: PGlite, user: string, key: string;
const retry = "a".repeat(64),
  input = "b".repeat(64);
beforeAll(async () => {
  db = await migratedDatabase();
}, 60000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("reset role; update plans set included_calls=1000 where id='free'");
  user = await makeAccount(db);
  key = await makeKey(db, user);
  await db.exec("set role service_role;");
});
async function reserve(
  id: string | null,
  hash: string | null = null,
  payload: string | null = null,
  fanout = 1,
) {
  const reply = await db.query<{
    result: {
      state: string;
      delivery_id?: string;
      status?: number;
      request_id?: string;
      billable?: boolean;
    };
  }>("select public.reserve_product_read($1,$2,$3,$4,$5,$6) as result", [
    user,
    key,
    id,
    hash,
    payload,
    fanout,
  ]);
  return reply.rows[0].result;
}
const commit = (id: string, ok = true, status = 200, confidence = 0.7, cost = 0.003) =>
  db.query(
    "insert into public.usage_events(user_id,api_key_id,delivery_id,tool,endpoint,status,confidence,product_returned,billable,calibration_version,cost_usd,request_id) values($1,$2,$3,'read_product','/api/v1/read_product',$4,$5,$6,$7,'fixture',$8,'req_one') returning delivery_id, retry_hash, input_hash,billable",
    [user, key, id, status, confidence, status === 200 ? ok : null, ok, cost],
  );
const slots = async () =>
  Number(
    (
      await db.query<{ n: string }>(
        "select count(*) as n from public.read_reservations where user_id=$1",
        [user],
      )
    ).rows[0].n,
  );
describe("product read reservations", () => {
  it("keeps the allowance calculation private and the verified SQL contract available", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec("set role " + role);
      await expect(
        db.query("select * from legibility_meter_private.entitlement_check($1)", [user]),
      ).rejects.toMatchObject({ code: "42501" });
      if (role !== "service_role")
        await expect(
          db.query("select * from public.entitlement_check($1)", [user]),
        ).rejects.toMatchObject({ code: "42501" });
    }
    const result = await db.query(
      "select allowed, reason, plan_id from public.entitlement_check($1)",
      [user],
    );
    expect(result.rows).toEqual([{ allowed: true, reason: "ok", plan_id: "free" }]);
  });

  it("rejects older PostgREST callers before admission and checks reservations too", async () => {
    const approve = () => db.query("select allowed from public.entitlement_check($1)", [user]);
    const mark = (headers: string) =>
      db.query("select set_config('request.headers',$1,false)", [headers]);
    await db.exec("set request.method='POST'");
    try {
      for (const headers of ["", "{}", '{"x-legibility-meter":"legacy"}']) {
        await mark(headers);
        await expect(approve()).rejects.toMatchObject({ code: "P0105" });
        await expect(reserve(randomUUID())).rejects.toMatchObject({ code: "P0105" });
        expect(await slots()).toBe(0);
      }
      await mark('{"x-legibility-meter":"receipts-v1"}');
      expect((await approve()).rows).toEqual([{ allowed: true }]);
      const id = randomUUID();
      expect((await reserve(id)).state).toBe("reserved");
      await mark("{}");
      await expect(commit(id)).rejects.toMatchObject({ code: "P0105" });
      expect(await slots()).toBe(1);
      await mark('{"x-legibility-meter":"receipts-v1"}');
      expect((await commit(id)).rows[0]).toMatchObject({ delivery_id: id, billable: true });
      expect(await slots()).toBe(0);
    } finally {
      await db.exec("reset request.headers; reset request.method");
    }
  });

  it("blocks direct callers and wrong key owners", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await expect(reserve(randomUUID())).rejects.toThrow(/permission denied/i);
      await expect(slots()).rejects.toThrow(/permission denied/i);
    }
    await db.exec("set role service_role");
    key = randomUUID();
    expect((await reserve(randomUUID())).state).toBe("revoked");
  });
  it("recognises a retried operation, a collision, and an independent read", async () => {
    const id = randomUUID();
    expect(await reserve(id, retry, input, 5)).toEqual({ state: "reserved", delivery_id: id });
    expect((await reserve(randomUUID(), retry, input, 5)).state).toBe("pending");
    expect((await reserve(randomUUID(), retry, retry)).state).toBe("conflict");
    expect(await slots()).toBe(1);
    expect((await commit(id)).rows).toEqual([
      { delivery_id: id, retry_hash: retry, input_hash: input, billable: true },
    ]);
    await expect(commit(id)).rejects.toThrow(/no open reservation/i);
    expect(await reserve(randomUUID(), retry, input, 5)).toEqual({
      state: "recorded",
      request_id: "req_one",
      billable: true,
      status: 200,
    });
    expect((await reserve(randomUUID(), retry, retry)).state).toBe("conflict");
    expect(await slots()).toBe(0);
    const fresh = randomUUID();
    expect((await reserve(fresh)).state).toBe("reserved");
    await commit(fresh);
    expect(
      (
        await db.query("select count(*)::int n from usage_events where user_id=$1 and billable", [
          user,
        ])
      ).rows,
    ).toEqual([{ n: 2 }]);
  });
  it("a receipt lookup can neither reserve nor dispatch another call", async () => {
    await expect(reserve(null)).rejects.toThrow(/invalid reservation/i);
    expect(await reserve(null, retry, input)).toEqual({ state: "busy" });
    expect(await slots()).toBe(0);
    const id = randomUUID();
    await reserve(id, retry, input);
    expect(await reserve(null, retry, input)).toEqual({ state: "pending" });
    await commit(id);
    expect((await reserve(null, retry, input)).state).toBe("recorded");
    expect(await slots()).toBe(0);
  });
  it("limits in-flight calls and returns the last free slot after a miss", async () => {
    await db.exec(
      "reset role; update plans set included_calls=1 where id='free';set role service_role",
    );
    const id = randomUUID();
    expect((await reserve(id)).state).toBe("reserved");
    expect((await reserve(randomUUID())).state).toBe("busy");
    await commit(id, false, 200, 0.2);
    const next = randomUUID();
    expect((await reserve(next)).state).toBe("reserved");
    await commit(next);
    expect((await reserve(randomUUID())).state).toBe("busy");
  });
  it("cancels abandoned reservations and rejects late commits", async () => {
    const id = randomUUID();
    await reserve(id, retry, input);
    await db.exec(
      "reset role;update public.read_reservations set expires_at=now()-interval '1 sec';set role service_role",
    );
    await expect(commit(id)).rejects.toThrow(/no open reservation/i);
    expect((await reserve(randomUUID(), retry, input)).state).toBe("reserved");
    expect(await slots()).toBe(1);
  });
  it("rechecks key revocation before completing", async () => {
    const id = randomUUID();
    await reserve(id);
    await db.query("update api_keys set revoked_at=now() where id=$1", [key]);
    await expect(commit(id)).rejects.toThrow(/key revoked/i);
    expect((await reserve(randomUUID())).state).toBe("revoked");
  });
  it("rejects a contradictory charge, bad fan-out and over-budget costs", async () => {
    const id = randomUUID();
    await expect(reserve(id, null, null, 6)).rejects.toThrow(/invalid reservation/i);
    await reserve(id);
    await expect(commit(id, true, 200, 0.69999)).rejects.toThrow(/inconsistent read/i);
    await expect(commit(id, true, 201, 1)).rejects.toThrow(/inconsistent read/i);
    await expect(commit(id, true, 200, 1, 2)).rejects.toThrow(/inconsistent read/i);
    await commit(id, false, 502, 0);
    expect(await slots()).toBe(0);
  });
  it("rechecks a safety fuse before billing and bounds parallel exposure", async () => {
    await db.query(
      "insert into usage_events(user_id,api_key_id,tool,cost_usd) values($1,$2,'read_product',29.99)",
      [user, key],
    );
    const id = randomUUID();
    expect((await reserve(id)).state).toBe("reserved");
    expect((await reserve(randomUUID())).state).toBe("busy");
    await db.query(
      "insert into usage_events(user_id,api_key_id,tool,cost_usd) values($1,$2,'read_product',.02)",
      [user, key],
    );
    await expect(commit(id)).rejects.toThrow(/allowance changed/i);
  });
  it("does not hard-stop paid monthly overage, still honours the rate window", async () => {
    await db.exec(
      "reset role; update plans set included_calls=1 where id='starter';set role service_role",
    );
    await db.query(
      "insert into subscriptions(user_id,plan_id,status) values($1,'starter','active')",
      [user],
    );
    const { rows } = await db.query<{ lim: number }>("select * from rate_check($1)", [user]);
    const id = randomUUID();
    expect((await reserve(id)).state).toBe("reserved");
    await db.query(
      "insert into usage_events(user_id,api_key_id,tool,billable) select $1,$2,'read_product',true from generate_series(1,$3::int)",
      [user, key, rows[0].lim - 1],
    );
    expect((await reserve(randomUUID())).state).toBe("busy");
    await commit(id);
  });
});
