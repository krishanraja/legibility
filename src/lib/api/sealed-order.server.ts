// Buying a sealed page. An order is a page, a day (or every day) and a Stripe checkout. The page
// of proof opens only when Stripe itself says the checkout was paid. No card detail comes here.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { boundedText } from "./bounded-json";
import { pageKey } from "./page-key";
import { proofRows, type ProofRow } from "./proof-file";
import { isPublicPage, publicReference } from "./public-reference";
import { createLimiter } from "./rate-limit";
import { keptDay, type KeptDay } from "./sale-answer";
import { keptPage } from "./sale-check.server";
import { EVERY_DAY_CENTS, offersEveryDay, ONE_DAY_CENTS } from "./sealed-order";
import { isOn } from "./switches";
import { confirmedLookup } from "./unavailable";

export const orderRequest = z.strictObject({
  url: z.string().refine(isPublicPage).transform(publicReference),
  /** One day, or null for every day we hold. */
  day: z.iso.date().nullable(),
});

const session = z.object({
  id: z.string().regex(/^cs_[A-Za-z0-9_]{1,250}$/),
  mode: z.literal("payment"),
  client_reference_id: z.string(),
  currency: z.literal("usd"),
  amount_total: z.int(),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  url: z
    .string()
    .regex(/^https:\/\/checkout\.stripe\.com\/\S+$/)
    .nullable(),
});

async function stripe(path: string, secret: string, form?: Record<string, string>, key?: string) {
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    method: form ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      authorization: `Bearer ${secret}`,
      ...(key ? { "Idempotency-Key": key } : {}),
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form && new URLSearchParams(form),
  });
  const text = await boundedText(response, 131_072);
  if (!response.ok) throw new Error(`Stripe answered ${response.status}`);
  return session.parse(JSON.parse(text));
}

export type OrderResult =
  | { state: "open"; url: string }
  | { state: "not_open" | "nothing_to_sell" | "failed" };

/** Starts the payment for one page. Nothing is offered that could not be proved afterwards. */
export async function orderSealedPage(
  order: z.infer<typeof orderRequest>,
  origin: string,
): Promise<OrderResult> {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!isOn("lookup") || !secret) return { state: "not_open" };
  const page = pageKey(order.url);
  const sealed = (await keptPage(page)).filter((row) => row.sealed);
  const { day } = order;
  if (day ? !sealed.some((row) => row.day === day) : !offersEveryDay(sealed.length))
    return { state: "nothing_to_sell" };

  const id = randomBytes(24).toString("base64url");
  const cents = day ? ONE_DAY_CENTS : EVERY_DAY_CENTS;
  const link = `${origin}/sealed/${id}`;
  const what = day ? `Sealed page, ${day}` : `Sealed page, every day held (${sealed.length})`;
  try {
    const kept = await supabaseAdmin
      .from("sealed_orders")
      .insert({ id, page, url: order.url, day, cents });
    if (kept.error) throw new Error("the order was not kept");
    const made = await stripe(
      "",
      secret,
      {
        mode: "payment",
        customer_creation: "always",
        client_reference_id: id,
        success_url: link,
        cancel_url: `${origin}/lookup`,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(cents),
        "line_items[0][price_data][product_data][name]": what,
        "line_items[0][price_data][product_data][description]": page.slice(0, 500),
        // Stripe prints this on its own receipt, so the buyer can find the page again.
        "payment_intent_data[description]": `${what}. Open it at ${link}`,
      },
      `sealed-${id}`,
    );
    if (!made.url || made.amount_total !== cents) throw new Error("another price came back");
    const bound = await supabaseAdmin
      .from("sealed_orders")
      .update({ session: made.id })
      .eq("id", id);
    if (bound.error) throw new Error("the checkout was not kept");
    return { state: "open", url: made.url };
  } catch (error) {
    console.error("[sealed order]", (error as Error).message);
    return { state: "failed" };
  }
}

const orders = z
  .array(
    z.object({
      id: z.string(),
      page: z.string(),
      url: z.string(),
      day: z.string().nullable(),
      cents: z.int(),
      session: z.string().nullable(),
      paid_at: z.string().nullable(),
      created_at: z.string(),
    }),
  )
  .max(1);

type Order = z.infer<typeof orders>[number];
type Found =
  | { state: "paid"; order: Order }
  | { state: "unpaid"; url: string }
  | { state: "checking" };

/** Stripe is asked about one unpaid order this often. Billing shares the same allowance. */
const perMinute = createLimiter(6, 60_000);

/** An order, and what Stripe says about its payment when we have not written that down yet. */
async function findOrder(id: string): Promise<Found | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(id)) return null;
  const [order] = await confirmedLookup(
    "sealed order",
    () =>
      supabaseAdmin
        .from("sealed_orders")
        .select("id,page,url,day,cents,session,paid_at,created_at")
        .eq("id", id),
    orders,
  );
  if (!order) return null;
  if (order.paid_at) return { state: "paid", order };
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!order.session || !secret) return { state: "unpaid", url: order.url };
  if (perMinute.take(id)) return { state: "checking" };
  try {
    const paid = await stripe(`/${order.session}`, secret);
    if (
      paid.payment_status !== "paid" ||
      paid.client_reference_id !== id ||
      paid.amount_total !== order.cents
    )
      return { state: "unpaid", url: order.url };
  } catch (error) {
    console.error("[sealed order]", (error as Error).message);
    return { state: "checking" };
  }
  const saved = await supabaseAdmin
    .from("sealed_orders")
    .update({ paid_at: new Date().toISOString() })
    .eq("id", id);
  // Paid is paid. The next visit asks Stripe again if this was not written down.
  if (saved.error) console.error("[sealed order] payment not written down", saved.error.code);
  return { state: "paid", order };
}

/** One day, or every day held up to the day it was bought. Later days are not part of the order. */
const bought = (order: Order) => (row: { day: string }) =>
  order.day ? row.day === order.day : row.day <= order.created_at.slice(0, 10);

export type SealedPage =
  | { state: "paid"; url: string; days: KeptDay[] }
  | { state: "unpaid"; url: string }
  | { state: "checking" };

/** What a buyer sees at an order's own address, or null when there is no such order. */
export async function sealedPage(id: string): Promise<SealedPage | null> {
  const found = await findOrder(id);
  if (found?.state !== "paid") return found;
  const { page, url } = found.order;
  const rows = (await keptPage(page)).filter((row) => row.sealed).filter(bought(found.order));
  return { state: "paid", url, days: rows.map(keptDay) };
}

/** The proof behind a paid order, twenty days at a time. */
export async function proofDays(id: string, after: string | null): Promise<ProofRow[]> {
  const found = await findOrder(id);
  if (found?.state !== "paid") return [];
  const { page, day } = found.order;
  const rows = await confirmedLookup(
    "proof",
    () => supabaseAdmin.rpc("kept_proof", { _page: page, _day: day, _after: after }),
    proofRows,
  );
  return rows.filter(bought(found.order));
}
