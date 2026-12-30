import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { boundedText } from "@/lib/api/bounded-json";
import { postOnly } from "@/lib/api/http";
import { billingEvent, billingSnapshot, billingReview } from "@/lib/api/stripe-event.server";
import { verifySignature } from "@/lib/api/stripe-signature";
import type { Json } from "@/integrations/supabase/types";

const limit = 1024 * 1024;
const response = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("recorded") }),
  z.strictObject({ state: z.literal("fetch"), cursor: z.int().nonnegative() }),
  z.strictObject({ state: z.literal("retry") }),
]);

async function reconcile(payload: unknown, key: string) {
  const review = billingReview(payload, key);
  if (review) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signal = AbortSignal.timeout(6000);
    const { error } = await supabaseAdmin
      .from("ops_alerts")
      .upsert(review, { onConflict: "stripe_event_id", ignoreDuplicates: true })
      .abortSignal(signal);
    if (error) throw Error("Billing review write failed");
    const receipt = await supabaseAdmin
      .from("ops_alerts")
      .select("kind")
      .eq("stripe_event_id", review.stripe_event_id)
      .abortSignal(signal)
      .single();
    if (receipt.error || receipt.data?.kind !== review.kind)
      throw Error("Billing review unconfirmed");
    return;
  }
  const event = billingEvent(payload, key);
  if (!event) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // A retry shares this deadline. Only read the provider, never create a
  // payment, charge a card or trigger an automatic overage from a webhook.
  const signal = AbortSignal.timeout(12000);
  async function load(path: string) {
    const res = await fetch("https://api.stripe.com/v1/" + path, {
      headers: { authorization: "Bearer " + key, "Stripe-Version": "2026-11-18.endive" },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (res.status !== 200) {
      await res.body?.cancel();
      throw Error("Provider lookup unavailable");
    }
    return JSON.parse(await boundedText(res, limit)) as unknown;
  }
  const apply = async (cursor: number | null, snapshot: Json) => {
    const { data, error } = await supabaseAdmin
      .rpc("reconcile_billing", {
        _event_id: event.id,
        _kind: event.type,
        _resource_id: event.data.object.id,
        _cursor: cursor,
        _snapshot: snapshot,
      })
      .abortSignal(signal);
    if (error) throw Error("Billing receipt unavailable");
    return response.parse(data);
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const receipt = await apply(null, null);
    if (receipt.state === "recorded") return;
    if (receipt.state !== "fetch") break;
    const current = await billingSnapshot(event, load);
    if ("product" in current) {
      // Read the kept row, then ask Stripe again, so an older answer cannot replace a newer one.
      const { evidencePlan, keepEvidencePlan } = await import("@/lib/api/evidence-billing.server");
      const held = await evidencePlan(current.user_id);
      const latest = await billingSnapshot(event, load);
      if (!("product" in latest)) throw Error("Conflicting billing changes");
      await keepEvidencePlan(held, latest, signal);
      return;
    }
    const result = await apply(receipt.cursor, current);
    if (result.state === "recorded") return;
    if (result.state !== "retry") break;
  }
  throw Error("Conflicting billing changes");
}

export const Route = createFileRoute("/api/stripe/webhook")({
  server: {
    handlers: {
      ...postOnly,
      POST: async ({ request }) => {
        const secret = process.env.STRIPE_WEBHOOK_SECRET;
        const key = process.env.STRIPE_SECRET_KEY;
        if (!secret || !key) return new Response("billing not configured", { status: 503 });

        let payload: unknown;
        try {
          const raw = await boundedText(request, limit);
          if (!verifySignature(raw, request.headers.get("stripe-signature"), secret))
            return new Response("bad signature", { status: 400 });
          payload = JSON.parse(raw);
        } catch (error) {
          return new Response("bad payload", { status: error instanceof RangeError ? 413 : 400 });
        }
        try {
          await reconcile(payload, key);
          return Response.json({ received: true });
        } catch {
          // Do not log customer identifiers, signed data or provider diagnostics.
          // Stripe redelivers an unconfirmed event on its own backoff schedule.
          console.error(
            "[stripe webhook] Reconciliation failed. Check the event and subscription in Stripe.",
          );
          return Response.json({ error: "handler_failed" }, { status: 500 });
        }
      },
    },
  },
});
