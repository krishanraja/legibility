import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const STRIPE_API = "https://api.stripe.com/v1";

import { APP_ORIGIN } from "@/config/product";

function baseUrl() {
  return process.env.APP_BASE_URL ?? APP_ORIGIN;
}

async function portal(params: { customer: string; return_url: string }, sk: string) {
  const path = "billing_portal/sessions";
  const body = new URLSearchParams(params);
  // A fresh click needs a new short-lived, potentially browser-bound portal session.
  const key = crypto.randomUUID();
  const res = await fetch(`${STRIPE_API}/${path}`, {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    redirect: "error",
    headers: {
      authorization: `Bearer ${sk}`,
      "content-type": "application/x-www-form-urlencoded",
      "Idempotency-Key": key,
    },
    body,
  });
  const { verifiedPortal } = await import("./checkout.server");
  const session = await verifiedPortal(res, sk, params.customer, params.return_url);
  if (!session) throw new Error("We could not open billing. Please try again.");
  return session;
}

// Only a signed-in account can start or resume checkout. Both the public
// card and the billing screen send the price and terms the buyer saw.
export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      plan: z.enum(["starter", "growth"]),
      amount: z.int().positive(),
      terms: z.strictObject({
        included: z.int().positive(),
        overageMicros: z.int().positive(),
        perMinute: z.int().positive(),
      }),
      replace: z.uuid().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Billing is not configured.");
    const user = context.userId;
    const email = context.verifiedEmail;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { openCheckout } = await import("./checkout.server");
    const signal = AbortSignal.timeout(12000);
    const result = await openCheckout({
      ...data,
      user,
      email,
      secret,
      origin: baseUrl(),
      signal,
      async persist(_prior, _session) {
        const response = await supabaseAdmin
          .rpc("checkout_attempt", {
            _user_id: user,
            _plan: data.plan,
            _amount: data.amount,
            _terms: data.terms,
            _prior,
            _session,
          })
          .abortSignal(signal);
        if (response.status !== 200 || response.error) throw Error("No checkout receipt");
        return response.data;
      },
    });
    if (result.state === "unavailable") console.error("[billing] checkout could not be verified");
    return result;
  });

export const createEvidenceCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { openEvidenceCheckout } = await import("./evidence-billing.server");
    return openEvidenceCheckout(context.userId, context.verifiedEmail);
  });

export const getEvidenceState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { evidenceState } = await import("./evidence-billing.server");
    return evidenceState(context.userId);
  });

// Open the Stripe billing portal for the signed-in user's existing customer. The evidence
// subscription has a Stripe customer of its own.
export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ plan: z.enum(["api", "evidence"]) }).optional())
  .handler(async ({ data, context }) => {
    const sk = process.env.STRIPE_SECRET_KEY;
    if (!sk) throw new Error("Billing is not configured.");
    const userId = (context as { userId: string }).userId;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      data: sub,
      status,
      error,
    } = await supabaseAdmin
      .from(data?.plan === "evidence" ? "evidence_plans" : "subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (status !== 200 || error) throw new Error("We could not verify the billing account.");
    const customer = sub?.stripe_customer_id;
    if (!customer || !/^cus_[A-Za-z0-9_]{1,250}$/.test(customer))
      throw new Error("No billing account yet. Subscribe first.");

    return portal({ customer, return_url: `${baseUrl()}/dashboard/billing` }, sk);
  });
