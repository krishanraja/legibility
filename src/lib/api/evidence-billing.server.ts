// Self-serve evidence subscription at 299 USD a month. Checkout stays shut until
// LEGIBILITY_EVIDENCE_BILLING is on and STRIPE_EVIDENCE_PRICE_ID is set. This file never
// creates a Stripe product or price.
import { z } from "zod";
import { APP_ORIGIN } from "@/config/product";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { boundedText } from "./bounded-json";
import { isOn } from "./switches";

export const EVIDENCE_PRICE_CENTS = 29900;
const priceId = () => process.env.STRIPE_EVIDENCE_PRICE_ID || "";
const secret = () => process.env.STRIPE_SECRET_KEY || "";

export function evidenceBillingReady() {
  return isOn("evidenceBilling") && /^price_[A-Za-z0-9_]{1,250}$/.test(priceId()) && !!secret();
}

const session = z.object({
  id: z.string().regex(/^cs_[A-Za-z0-9_]{1,250}$/),
  url: z.string().regex(/^https:\/\/checkout\.stripe\.com\//),
  amount_subtotal: z.literal(EVIDENCE_PRICE_CENTS),
  currency: z.literal("usd"),
});

const plan = z
  .strictObject({
    status: z.enum(["incomplete", "active", "past_due", "canceled"]),
    stripe_customer_id: z.string().nullable(),
    stripe_subscription_id: z.string().nullable(),
    updated_at: z.string(),
  })
  .nullable();
export type EvidencePlan = z.infer<typeof plan>;

/** The account's evidence subscription, or null when it never had one. */
export async function evidencePlan(user: string): Promise<EvidencePlan> {
  const { data, error } = await supabaseAdmin
    .from("evidence_plans")
    .select("status,stripe_customer_id,stripe_subscription_id,updated_at")
    .eq("user_id", user)
    .maybeSingle();
  if (error) throw new Error("The evidence subscription could not be read.");
  return plan.parse(data);
}

/** What the billing screen needs to know, and nothing about the payment account. */
export async function evidenceState(user: string) {
  const held = await evidencePlan(user);
  return {
    open: evidenceBillingReady(),
    status: held?.status ?? null,
    manageable: !!held?.stripe_customer_id,
  };
}

export async function openEvidenceCheckout(user: string, email?: string) {
  if (!evidenceBillingReady())
    return { state: "unavailable" as const, message: "The evidence subscription is not open yet." };
  const held = await evidencePlan(user);
  if (held?.status === "active" || held?.status === "past_due")
    return {
      state: "unavailable" as const,
      message: "This account already has the evidence subscription.",
    };
  const origin = process.env.APP_BASE_URL ?? APP_ORIGIN;
  const params = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": priceId(),
    "line_items[0][quantity]": "1",
    success_url: `${origin}/dashboard/billing?evidence=success`,
    cancel_url: `${origin}/dashboard/billing?evidence=cancel`,
    client_reference_id: user,
    "metadata[user_id]": user,
    "metadata[plan]": "evidence",
    "subscription_data[metadata][user_id]": user,
    "subscription_data[metadata][plan]": "evidence",
  });
  if (held?.stripe_customer_id) params.set("customer", held.stripe_customer_id);
  else if (email) params.set("customer_email", email);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret()}`,
      "content-type": "application/x-www-form-urlencoded",
      // A double click opens one checkout. A later attempt, or one after a cancellation, is new.
      "Idempotency-Key": `evidence-${user}-${held?.stripe_subscription_id ?? "first"}-${new Date().toISOString().slice(0, 13)}`,
    },
    body: params,
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return { state: "unavailable" as const, message: "Checkout could not open." };
  }
  const parsed = session.safeParse(JSON.parse(await boundedText(response, 65536)));
  if (!parsed.success)
    return { state: "unavailable" as const, message: "Checkout could not be verified." };
  return { state: "open" as const, url: parsed.data.url };
}

type Snapshot = {
  user_id: string;
  customer: string;
  subscription: string;
  status: string;
  price?: string;
  trial?: boolean;
};

const STATUSES: Record<string, NonNullable<EvidencePlan>["status"]> = {
  active: "active",
  past_due: "past_due",
  canceled: "canceled",
};

/**
 * Keeps what Stripe says about one evidence subscription. `held` is the row read before Stripe
 * was asked. Another notification that wrote in between makes this one fail, and Stripe sends
 * it again. Only a paid subscription at the evidence price is kept as active.
 */
export async function keepEvidencePlan(held: EvidencePlan, now: Snapshot, signal: AbortSignal) {
  const status = (!now.trial && STATUSES[now.status]) || "incomplete";
  if (status !== "canceled" && now.price !== priceId())
    throw new Error("Unrecognised evidence price");
  const known = held?.stripe_subscription_id;
  // A cancellation is final, and news of an older subscription cannot end the current one.
  if (known === now.subscription && held?.status === "canceled") return;
  if (known && known !== now.subscription) {
    if (status !== "active" && held.status !== "canceled") return;
    if (held.status === "active" || held.status === "past_due")
      throw new Error("Two live evidence subscriptions");
  }
  const row = {
    status,
    stripe_customer_id: now.customer,
    stripe_subscription_id: now.subscription,
    updated_at: new Date().toISOString(),
  };
  const table = supabaseAdmin.from("evidence_plans");
  const { data, error } = await (
    held
      ? table.update(row).eq("user_id", now.user_id).eq("updated_at", held.updated_at)
      : table.insert({ user_id: now.user_id, ...row })
  )
    .select("status")
    .abortSignal(signal);
  if (error || data?.length !== 1 || data[0]?.status !== status)
    throw new Error("The evidence subscription was not kept");
}
