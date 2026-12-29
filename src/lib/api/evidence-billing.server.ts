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

export async function openEvidenceCheckout(user: string, email?: string) {
  if (!evidenceBillingReady())
    return { state: "unavailable" as const, message: "The evidence subscription is not open yet." };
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
  if (email) params.set("customer_email", email);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret()}`,
      "content-type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `evidence-${user}`,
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

export async function noteEvidencePlan(
  userId: string,
  status: "incomplete" | "active" | "past_due" | "canceled",
  customer?: string | null,
  subscription?: string | null,
) {
  await supabaseAdmin.from("evidence_plans").upsert({
    user_id: userId,
    status,
    stripe_customer_id: customer ?? null,
    stripe_subscription_id: subscription ?? null,
    updated_at: new Date().toISOString(),
  });
}
