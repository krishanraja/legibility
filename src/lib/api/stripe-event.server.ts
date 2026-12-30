import { z } from "zod";
import { mapStatus } from "./stripe-signature";

// Use the signed notification for identity. A snapshot in the notification can
// be older than a cancellation or a successful retry of a failed invoice.
const events = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);
const reference = (prefix: string) =>
  z.string().regex(new RegExp("^" + prefix + "_[A-Za-z0-9_]{1,250}$"));
const subId = reference("sub");
const customer = reference("cus");
const invoiceId = reference("in");
const metadata = z.object({ user_id: z.uuid().optional(), plan: z.string().optional() }).nullish();
const details = z.object({ subscription: subId, metadata });
const billingObject = z.looseObject({
  id: z.string(),
  customer,
  metadata,
  subscription: subId.nullish(),
  parent: z.object({ subscription_details: details.nullish() }).nullish(),
  client_reference_id: z.uuid().nullish(),
  mode: z.string().optional(),
  payment_status: z.string().optional(),
});
const notification = z.object({
  id: reference("evt"),
  type: z.string(),
  livemode: z.boolean(),
  data: z.object({ object: billingObject }),
});
const checkout = z.object({ data: z.object({ object: z.object({ mode: z.unknown() }) }) });
type Event = z.infer<typeof notification>;
type Evidence = z.infer<typeof billingObject>;

function checkEnvironment(event: { livemode: boolean }, secretKey: string) {
  if (
    (/^[sr]k_live_/.test(secretKey) && !event.livemode) ||
    (/^[sr]k_test_/.test(secretKey) && event.livemode)
  )
    throw Error("Unexpected billing environment");
}

// These events need review, never an automatic refund, charge or change
// of entitlement. Store only the event reference and a fixed instruction.
const reviews = new Map([
  ["charge.dispute.created", "Check the dispute deadline and evidence in Stripe."],
  ["charge.refunded", "Reconcile the refund with its invoice in Stripe."],
  ["radar.early_fraud_warning.created", "Review the payment in Stripe Radar."],
  ["invoice.payment_action_required", "Check the invoice and next payment step in Stripe."],
  [
    "checkout.session.async_payment_failed",
    "Check the delayed payment and subscription in Stripe.",
  ],
]);
export function billingReview(raw: unknown, secretKey: string) {
  const { type } = z.object({ type: z.string() }).parse(raw);
  const detail = reviews.get(type);
  if (!detail) return null;
  const event = z
    .object({
      id: reference("evt"),
      livemode: z.boolean(),
      data: z.object({ object: z.object({ id: z.string().min(1) }) }),
    })
    .parse(raw);
  checkEnvironment(event, secretKey);
  return { kind: type, detail, stripe_event_id: event.id };
}

export function billingEvent(raw: unknown, secretKey: string) {
  const kind = z.object({ type: z.string() }).parse(raw).type;
  if (!events.has(kind)) return null;
  // A sealed page is paid for once and keeps its own order. It is not a plan.
  if (kind.startsWith("checkout.") && checkout.parse(raw).data.object.mode !== "subscription")
    return null;
  const event = notification.parse(raw);
  checkEnvironment(event, secretKey);
  const obj = event.data.object;
  if (kind.startsWith("checkout.")) {
    reference("cs").parse(obj.id);
    if (kind === "checkout.session.completed" && obj.payment_status === "unpaid") return null;
    z.enum(["paid", "no_payment_required"]).parse(obj.payment_status);
    subId.parse(obj.subscription);
  } else if (kind.startsWith("invoice.")) invoiceId.parse(obj.id);
  else subId.parse(obj.id);
  return event;
}

const instant = z
  .int()
  .positive()
  .max(253402300799)
  .transform((n) => new Date(n * 1000).toISOString());
const period = {
  current_period_start: instant.nullish(),
  current_period_end: instant.nullish(),
};
const subscription = billingObject.extend({
  object: z.literal("subscription"),
  id: subId,
  livemode: z.boolean(),
  metadata: z.object({ user_id: z.uuid(), plan: z.string().optional() }),
  status: z.enum([
    "active",
    "trialing",
    "past_due",
    "incomplete",
    "incomplete_expired",
    "unpaid",
    "paused",
    "canceled",
  ]),
  cancel_at_period_end: z.boolean(),
  ...period,
  items: z
    .object({
      data: z.array(z.object({ ...period, price: z.object({ id: reference("price") }) })).max(1),
      has_more: z.literal(false).optional(),
    })
    .optional(),
  latest_invoice: z
    .union([invoiceId, billingObject.extend({ id: invoiceId, status: z.string() })])
    .nullish(),
});
const money = z.int().min(0).max(2147483647);
const invoice = billingObject.extend({
  object: z.literal("invoice"),
  id: invoiceId,
  livemode: z.boolean(),
  status: z.enum(["open", "paid", "void", "uncollectible", "draft"]),
  currency: z.string().regex(/^[a-z]{3}$/),
  amount_paid: money,
  amount_remaining: money,
  created: instant,
  period_start: instant,
  period_end: instant,
  hosted_invoice_url: z
    .string()
    .regex(/^https:\/\/invoice\.stripe\.com\//)
    .nullish(),
  invoice_pdf: z
    .string()
    .regex(/^https:\/\/(?:invoice|pay)\.stripe\.com\//)
    .nullish(),
});

function same<T>(value: T, also: (T | null | undefined)[]) {
  if (also.some((x) => x != null && x !== value)) throw Error("Inconsistent billing reference");
}
function related(obj: Evidence) {
  return [obj.subscription, obj.parent?.subscription_details?.subscription];
}
function owners(obj: Evidence) {
  return [
    obj.client_reference_id,
    obj.metadata?.user_id,
    obj.parent?.subscription_details?.metadata?.user_id,
  ];
}

export async function billingSnapshot(event: Event, load: (path: string) => Promise<unknown>) {
  const input = event.data.object;
  let id = input.subscription;
  let bill;
  if (event.type.startsWith("invoice.")) {
    bill = invoice.parse(await load("invoices/" + input.id));
    same(input.id, [bill.id]);
    same(event.livemode, [bill.livemode]);
    same(input.customer, [bill.customer]);
    id = bill.parent?.subscription_details?.subscription ?? bill.subscription;
    same(id, related(input));
    if (event.type === "invoice.paid" && bill.status !== "paid") throw Error("Unconfirmed invoice");
  } else if (event.type.startsWith("customer.")) id = input.id;

  const statement = bill
    ? {
        id: bill.id,
        status: bill.status,
        currency: bill.currency,
        amount_cents: bill.status === "paid" ? bill.amount_paid : bill.amount_remaining,
        created_at: bill.created,
        hosted_url: bill.hosted_invoice_url,
        pdf_url: bill.invoice_pdf,
        period_start: bill.period_start,
        period_end: bill.period_end,
      }
    : undefined;
  if (!id) return { customer: input.customer, invoice: statement };

  // Deletion is terminal. The signed cancellation must survive a retired price
  // or a provider outage. Every mutable event gets the current subscription.
  const ended = event.type === "customer.subscription.deleted";
  const sub = subscription.parse(
    ended ? event.data.object : await load("subscriptions/" + id + "?expand[]=latest_invoice"),
  );
  same(id, [sub.id, ...(bill ? related(bill) : [])]);
  same(input.customer, [sub.customer]);
  same(event.livemode, [sub.livemode]);
  const user = sub.metadata.user_id;
  same(user, [...owners(input), ...(bill ? owners(bill) : [])]);
  if (ended && sub.status !== "canceled") throw Error("Unconfirmed cancellation");
  if (sub.status === "active") {
    const latest = sub.latest_invoice;
    if (!latest || typeof latest === "string" || latest.status !== "paid")
      throw Error("Unconfirmed payment");
    if (bill && latest.id === bill.id && bill.status !== latest.status)
      throw Error("Invoice changed during lookup");
    same(id, related(latest));
    same(input.customer, [latest.customer]);
    same(user, owners(latest));
  }
  const item = sub.items?.data[0];
  return {
    user_id: user,
    customer: input.customer,
    subscription: id,
    status: mapStatus(sub.status),
    price: item?.price.id,
    period_start: item?.current_period_start ?? sub.current_period_start,
    period_end: item?.current_period_end ?? sub.current_period_end,
    cancel_at_period_end: sub.cancel_at_period_end,
    invoice: statement,
    // Written by our own checkout. The evidence subscription is kept apart from the API plans.
    ...(sub.metadata.plan === "evidence" && {
      product: "evidence" as const,
      trial: sub.status === "trialing",
    }),
  };
}
