import { describe, it, expect, vi } from "vitest";
import { billingEvent, billingSnapshot, billingReview } from "./stripe-event.server";

const user_id = "5704d3cc-3015-4032-b478-c7bf24fa841e";
const second = "64cde5b3-e61f-491b-ba74-ad660ae7c77f";
const shared = { customer: "cus_1", livemode: false, metadata: { user_id } };
const invoice = {
  ...shared,
  id: "in_1",
  object: "invoice",
  status: "paid",
  currency: "usd",
  amount_paid: 2900,
  amount_remaining: 0,
  created: 1800000100,
  period_start: 1800000000,
  period_end: 1802000000,
  parent: { subscription_details: { subscription: "sub_1", metadata: { user_id } } },
};
const current = { current_period_start: 1800000000, current_period_end: 1802000000 };
const item = { price: { id: "price_starter" }, ...current };
const sub = {
  ...shared,
  id: "sub_1",
  object: "subscription",
  items: { data: [item] },
  latest_invoice: invoice,
  status: "active",
  cancel_at_period_end: false,
};
const checkout = {
  ...shared,
  id: "cs_test_A",
  mode: "subscription",
  client_reference_id: user_id,
  payment_status: "paid",
  subscription: "sub_1",
};
const raw = (type: string, object: unknown) => ({
  id: "evt_1",
  type,
  livemode: false,
  data: { object },
});
const parse = (type: string, object: unknown) => billingEvent(raw(type, object), "test")!;
const complete = "checkout.session.completed";
const paid = "invoice.paid";
const failed = "invoice.payment_failed";
const updated = "customer.subscription.updated";
const deleted = "customer.subscription.deleted";
const session = parse(complete, checkout);
const lookup = (s: unknown = sub, b: unknown = invoice) =>
  vi.fn(async (path: string) => (path.startsWith("invoices/") ? b : s));

describe("identity before payment or plan", () => {
  it("ignores unrelated, one-off and pending checkout with no entitlement", () => {
    expect(billingEvent({ type: "customer.created" }, "test")).toBeNull();
    expect(parse(complete, { ...checkout, mode: "payment" })).toBeNull();
    // A sealed page's order id is not an account id, and must not fail the shared webhook.
    const sealed = { ...checkout, mode: "payment", client_reference_id: "o".repeat(32) };
    expect(parse(complete, { ...sealed, customer: null, subscription: null })).toBeNull();
    expect(parse(complete, { ...checkout, payment_status: "unpaid" })).toBeNull();
    expect(parse("checkout.session.async_payment_succeeded", checkout)).toEqual(
      session && { ...session, type: "checkout.session.async_payment_succeeded" },
    );
    expect(() =>
      parse("checkout.session.async_payment_succeeded", { ...checkout, payment_status: "unpaid" }),
    ).toThrow();
  });
  it("test and live events cannot cross", () => {
    const event = raw(complete, checkout);
    expect(() => billingEvent(event, "rk_live_fixture")).toThrow(/environment/);
    expect(() => billingEvent({ ...event, livemode: true }, "sk_test_fixture")).toThrow(
      /environment/,
    );
    expect(billingEvent(event, "rk_test_fixture")).toBeTruthy();
  });
  it("only validated direct resource IDs can become lookup targets", () => {
    expect(() => parse(complete, { ...checkout, subscription: "sub_other?expand=x" })).toThrow();
    expect(() => parse(updated, { ...sub, id: "sub_A/sub_B" })).toThrow();
    expect(() => parse(paid, { ...invoice, id: "in_1#other" })).toThrow();
    expect(() => parse(complete, { ...checkout, client_reference_id: "not-an-account" })).toThrow();
  });
  it("takes the paid period from the item and keeps legacy subscriptions readable", async () => {
    const want = {
      user_id,
      subscription: "sub_1",
      status: "active",
      price: "price_starter",
      period_start: new Date(1800000000000).toISOString(),
      period_end: new Date(1802000000000).toISOString(),
    };
    const api = lookup();
    expect(await billingSnapshot(session, api)).toMatchObject(want);
    expect(api).toHaveBeenCalledWith("subscriptions/sub_1?expand[]=latest_invoice");
    expect(
      await billingSnapshot(
        parse(updated, sub),
        lookup({ ...sub, ...current, items: { data: [{ price: item.price }] } }),
      ),
    ).toMatchObject(want);
  });
  it.each([
    { metadata: { user_id: second } },
    { customer: "cus_2" },
    { id: "sub_2" },
    { livemode: true },
    { items: { data: [item, item] } },
    { items: { data: [item], has_more: true } },
    { status: "novel" },
    { latest_invoice: null },
    { latest_invoice: "in_1" },
    { latest_invoice: { ...invoice, status: "open" } },
    { latest_invoice: { ...invoice, customer: "cus_2" } },
    { latest_invoice: { ...invoice, subscription: "sub_2" } },
    { latest_invoice: { ...invoice, metadata: { user_id: second } } },
  ])("requires consistent activation evidence (%#)", async (patch) => {
    await expect(billingSnapshot(session, lookup({ ...sub, ...patch }))).rejects.toThrow();
  });
  it("does not grant a plan when the signed checkout references another owner", async () => {
    const bad = parse(complete, { ...checkout, client_reference_id: second });
    await expect(billingSnapshot(bad, lookup())).rejects.toThrow(/Inconsistent/);
  });
  it("uses the signed terminal cancellation even after the price is retired", async () => {
    const api = lookup();
    const cancel = parse(deleted, {
      ...sub,
      status: "canceled",
      items: undefined,
      latest_invoice: "in_1",
    });
    expect(await billingSnapshot(cancel, api)).toMatchObject({
      user_id,
      status: "canceled",
      subscription: "sub_1",
    });
    expect(api).not.toHaveBeenCalled();
    await expect(billingSnapshot(parse(deleted, sub), api)).rejects.toThrow(/cancellation/);
  });
  it("maps an open invoice to its remaining amount and checks the current subscription", async () => {
    const open = { ...invoice, status: "open", amount_paid: 900, amount_remaining: 2000 };
    const snapshot = await billingSnapshot(
      parse(failed, open),
      lookup({ ...sub, status: "past_due", latest_invoice: open }, open),
    );
    expect(snapshot).toMatchObject({
      status: "past_due",
      invoice: { id: "in_1", amount_cents: 2000, status: "open" },
    });
    expect(await billingSnapshot(parse(failed, open), lookup())).toMatchObject({
      status: "active",
      invoice: { id: "in_1", amount_cents: 2900, status: "paid" },
    });
    await expect(billingSnapshot(parse(paid, invoice), lookup(sub, open))).rejects.toThrow(
      /Unconfirmed invoice/,
    );
    await expect(billingSnapshot(parse(failed, open), lookup(sub, open))).rejects.toThrow(
      /changed during/,
    );
  });
  it("supports legacy and one-off invoices without inventing a subscriber", async () => {
    const old = { ...invoice, parent: null, subscription: "sub_1" };
    expect(await billingSnapshot(parse(paid, old), lookup(sub, old))).toMatchObject({
      subscription: "sub_1",
    });
    const oneOff = { ...invoice, parent: null };
    const api = lookup(null, oneOff);
    const snap = await billingSnapshot(parse(paid, oneOff), api);
    expect(snap).not.toHaveProperty("subscription");
    expect(snap).toMatchObject({ customer: "cus_1", invoice: { id: "in_1" } });
    expect(api).toHaveBeenCalledTimes(1);
  });
  it.each([
    { id: "in_2" },
    { customer: "cus_2" },
    { livemode: true },
    { subscription: "sub_2" },
    { amount_remaining: -1 },
    { hosted_invoice_url: "https://wrong.example/" },
    { invoice_pdf: "javascript:bad" },
    { parent: { subscription_details: { subscription: "sub_1", metadata: { user_id: second } } } },
  ])("rejects conflicting invoice facts (%#)", async (patch) => {
    await expect(
      billingSnapshot(parse(paid, invoice), lookup(sub, { ...invoice, ...patch })),
    ).rejects.toThrow();
  });
});

it("routes signed exceptions to review without private payment fields", () => {
  const rawEvent = raw("charge.refunded", {
    id: "ch_A",
    customer: "cus_1",
    email: "buyer@example.test",
  });
  expect(billingReview(rawEvent, "fixture")).toEqual({
    kind: rawEvent.type,
    stripe_event_id: rawEvent.id,
    detail: "Reconcile the refund with its invoice in Stripe.",
  });
  expect(() => billingReview(rawEvent, "rk_live_fixture")).toThrow(/environment/);
  expect(billingReview(raw(paid, invoice), "fixture")).toBeNull();
});
