import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect } from "vitest";
import { makeAccount, migratedDatabase } from "./supabase-stub";

let db: PGlite, user: string, other: string;
beforeAll(async () => {
  db = await migratedDatabase();
  user = await makeAccount(db);
  other = await makeAccount(db);
  await db.exec(
    "UPDATE public.plans SET stripe_price_id='price_' || id WHERE id in ('starter','growth')",
  );
}, 60000);
afterAll(async () => db?.close());
beforeEach(async () => {
  await db.exec("BEGIN; SET LOCAL ROLE service_role;");
});
afterEach(async () => {
  await db.exec("ROLLBACK;");
});

const subscription = () => ({
  user_id: user,
  subscription: "sub_A",
  customer: "cus_A",
  status: "active",
  price: "price_starter",
  period_start: "2026-12-03",
  period_end: "2027-01-03",
  cancel_at_period_end: false,
});
const invoice = {
  id: "in_A",
  created_at: "2026-12-05",
  amount_cents: 2900,
  currency: "usd",
  status: "paid",
};
const checkout = ["evt_A", "checkout.session.completed", "cs_A"];
const bill = ["evt_B", "invoice.paid", "in_A"];
const update = ["evt_C", "customer.subscription.updated", "sub_A"];
const gone = ["evt_D", "customer.subscription.deleted", "sub_A"];
const receipt = (event: string[], cursor: number | null = null, snapshot: object | null = null) =>
  db
    .query<{
      r: { cursor?: number; state: string };
    }>("SELECT public.reconcile_billing($1,$2,$3,$4,$5::jsonb) r", [...event, cursor, snapshot])
    .then((r) => r.rows[0].r);
const rows = async (sql: string) => (await db.query(sql)).rows;
const ledger = () =>
  rows(`SELECT plan_id,status,
 (SELECT count(*)::int FROM public.billing_receipts) AS n,
 (SELECT count(*)::int FROM public.invoices) AS bills FROM public.subscriptions`);
async function refuse(fn: () => Promise<unknown>, why: RegExp) {
  await db.exec("SAVEPOINT guard");
  await expect(fn()).rejects.toThrow(why);
  await db.exec("ROLLBACK TO guard");
}

describe("billing receipt and entitlement change are atomic", () => {
  it("requests a refresh if Stripe was read across another change to this account", async () => {
    const first = await receipt(checkout);
    expect(first).toEqual({ state: "fetch", cursor: 0 });
    expect(await receipt(bill, 0, { ...subscription(), invoice })).toEqual({ state: "recorded" });
    expect(await receipt(checkout, 0, subscription())).toEqual({ state: "retry" });
    const stamp = await receipt(checkout);
    expect(stamp.state).toBe("fetch");
    expect(await receipt(checkout, stamp.cursor!, subscription())).toEqual({ state: "recorded" });
    expect(await receipt(checkout)).toEqual({ state: "recorded" });
    expect(await receipt(bill, 0, { ...subscription(), invoice })).toEqual({ state: "recorded" });
    expect(await ledger()).toEqual([{ plan_id: "starter", status: "active", n: 2, bills: 1 }]);
    await refuse(
      () => receipt([checkout[0], checkout[1], "cs_other"]),
      /Conflicting billing receipt/,
    );
  });
  it("allows unrelated owners to finish independently, never swaps customers or subscriptions", async () => {
    await receipt(checkout, 0, subscription());
    const alt = { ...subscription(), user_id: other };
    for (const data of [
      { ...alt, subscription: "sub_B" },
      { ...alt, customer: "cus_B" },
    ]) {
      await refuse(() => receipt(["evt_E", checkout[1], "cs_B"], 0, data), /owner mismatch/);
    }
    await receipt(["evt_E", checkout[1], "cs_B"], 0, {
      ...alt,
      customer: "cus_B",
      subscription: "sub_B",
    });
    expect(await ledger()).toHaveLength(2);
    const cursor = (await receipt(update)).cursor!;
    await refuse(
      () => receipt(update, cursor, { ...subscription(), customer: "cus_B" }),
      /owner mismatch/,
    );
    await refuse(
      () => receipt(update, cursor, { ...subscription(), customer: "cus_X" }),
      /customer changed/,
    );
    await refuse(
      () =>
        receipt(["evt_E2", checkout[1], "cs_B2"], cursor, {
          ...subscription(),
          subscription: "sub_C",
        }),
      /Conflicting live/,
    );
  });
  it("fails closed on an unknown price, a bad period or an incomplete receipt", async () => {
    await refuse(
      () => receipt(checkout, 0, { ...subscription(), price: "price_missing" }),
      /Unrecognised billing price/,
    );
    await refuse(() => receipt(checkout, 0, { ...subscription(), period_end: null }), /period/);
    await refuse(() => receipt(checkout, 0, null), /billing snapshot/);
    await refuse(
      () => receipt(update, 0, { ...subscription(), subscription: "sub_wrong" }),
      /resource mismatch/,
    );
    await refuse(
      () => receipt(bill, 0, { ...subscription(), invoice: { ...invoice, id: "in_unknown" } }),
      /Invalid invoice/,
    );
    expect(await ledger()).toEqual([]);
    expect(await receipt(bill)).toEqual({ state: "fetch", cursor: 0 });
  });
  it("rolls back a subscription update if the invoice has a different owner or a paid state is contradicted", async () => {
    await receipt(bill, 0, { ...subscription(), invoice });
    const failed = ["evt_F", "invoice.payment_failed", invoice.id];
    const cursor = (await receipt(failed)).cursor!;
    for (const data of [
      { ...subscription(), status: "past_due", invoice: { ...invoice, status: "open" } },
      { ...subscription(), user_id: other, subscription: "sub_B", customer: "cus_B", invoice },
    ]) {
      await refuse(() => receipt(failed, cursor, data), /Conflicting invoice/);
    }
    expect(await ledger()).toEqual([{ plan_id: "starter", status: "active", n: 1, bills: 1 }]);
  });
  it("supports one-off invoices only when the customer is known", async () => {
    const snap = { customer: "cus_A", invoice };
    await refuse(() => receipt(bill, 0, snap), /no rows/);
    await receipt(checkout, 0, subscription());
    await receipt(bill, (await receipt(bill)).cursor!, snap);
    expect(await ledger()).toEqual([{ plan_id: "starter", status: "active", n: 2, bills: 1 }]);
  });
  it("keeps a cancellation terminal for that subscription, without canceling a later purchase", async () => {
    await receipt(checkout, 0, subscription());
    const apply = async (event: string[], snapshot: object) =>
      receipt(event, (await receipt(event)).cursor!, snapshot);
    const cancel = { ...subscription(), price: null, status: "canceled" };
    await apply(gone, cancel);
    await apply(update, subscription());
    expect(await ledger()).toEqual([{ plan_id: "free", status: "canceled", n: 3, bills: 0 }]);
    await apply(["evt_H", checkout[1], "cs_B"], {
      ...subscription(),
      subscription: "sub_B",
      customer: "cus_B",
      price: "price_growth",
    });
    await apply(["evt_I", gone[1], gone[2]], cancel);
    expect(await ledger()).toEqual([{ plan_id: "growth", status: "active", n: 5, bills: 0 }]);
  });
  it("keeps the delivery history and reconciler out of browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET LOCAL ROLE " + role);
      await refuse(() => receipt(checkout), /permission denied/);
      await refuse(() => rows("SELECT * FROM public.billing_receipts"), /permission denied/);
    }
  });
});
