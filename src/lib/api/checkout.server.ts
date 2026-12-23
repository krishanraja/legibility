import { z } from "zod";
import { boundedText } from "./bounded-json";

const sessionId = z.string().regex(/^cs_[A-Za-z0-9_]{1,250}$/);
const planName = z.enum(["starter", "growth"]);
type Plan = z.infer<typeof planName>;
const reservation = z.union([
  z.object({ state: z.enum(["subscribed", "changed", "unavailable", "pending", "saved"]) }),
  z.object({
    state: z.literal("ready"),
    id: z.uuid(),
    plan: planName,
    price: z.string().regex(/^price_[A-Za-z0-9_]{1,250}$/),
    cents: z.int().positive(),
    session: sessionId.nullable(),
    current: z.boolean(),
    canceled: z.string().nullable(),
  }),
]);

const identity = z.object({
  object: z.literal("checkout.session"),
  id: sessionId,
  livemode: z.boolean(),
  status: z.enum(["open", "expired", "complete"]),
  mode: z.literal("subscription"),
  client_reference_id: z.uuid(),
  customer_email: z.string().nullish(),
  metadata: z.object({ user_id: z.uuid(), attempt: z.uuid() }),
  subscription: z.string().nullable(),
});
const hostedOffer = z.object({
  url: z
    .string()
    .regex(/^https:\/\/checkout\.stripe\.com\/(?:c\/)?pay\/cs_[a-zA-Z0-9_]+(?:[?#]\S*)?$/),
  currency: z.literal("usd"),
  amount_subtotal: z.int().positive(),
  expires_at: z.int(),
  line_items: z.object({
    has_more: z.literal(false),
    data: z.tuple([
      z.object({
        quantity: z.literal(1),
        price: z.object({
          id: z.string(),
          currency: z.literal("usd"),
          unit_amount: z.int().positive(),
          type: z.literal("recurring"),
          recurring: z.object({
            interval: z.literal("month"),
            interval_count: z.literal(1),
            usage_type: z.literal("licensed"),
          }),
        }),
      }),
    ]),
  }),
});

type Request = {
  user: string;
  email?: string;
  plan: Plan;
  amount: number;
  replace?: string;
  origin: string;
  secret: string;
  signal: AbortSignal;
  persist: (prior: string | null, session: string | null) => Promise<unknown>;
};
export type CheckoutResult =
  | { state: "open"; url: string }
  | { state: "replace"; prior: string; plan: Plan; addressChanged?: true }
  | { state: "pending" | "subscribed" | "unavailable" | "changed" | "confirming" };

const unavailable = { state: "unavailable" } as const;
async function request(
  input: Request,
  path: string,
  key?: string,
  params?: Record<string, string>,
) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    method: key ? "POST" : "GET",
    signal: input.signal,
    redirect: "error",
    headers: {
      authorization: `Bearer ${input.secret}`,
      ...(key
        ? { "Idempotency-Key": key, "content-type": "application/x-www-form-urlencoded" }
        : {}),
    },
    body: params ? new URLSearchParams(params) : undefined,
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw Error("Checkout unavailable");
  }
  return JSON.parse(await boundedText(res, 131072)) as unknown;
}

// Never return a link from an uncommitted attempt. The account lock is
// released during Stripe I/O, so both new and resumed links need the final
// compare-and-bind. A second pass is allowed only after definitive closure.
export async function openCheckout(input: Request): Promise<CheckoutResult> {
  const { user, plan, email, amount, origin, replace } = input;
  const persist = async (prior: string | null, session: string | null) =>
    reservation.parse(await input.persist(prior, session));
  let prior: string | null = null;
  try {
    for (let pass = 0; pass < 2; pass++) {
      const row = await persist(prior, null);
      if (row.state !== "ready") return row.state === "saved" ? unavailable : { state: row.state };
      if (!prior && replace && row.id !== replace) return { state: "changed" };
      const same = row.current && row.plan === plan && row.cents === amount;
      if (!row.session && !same) return unavailable;

      const raw = row.session
        ? await request(input, `/${row.session}?expand%5B%5D=line_items`)
        : await request(input, "", `checkout-${row.id}`, {
            mode: "subscription",
            "line_items[0][price]": row.price,
            "line_items[0][quantity]": "1",
            "expand[]": "line_items",
            allow_promotion_codes: "true",
            success_url: `${origin}/dashboard/billing?status=success`,
            cancel_url: `${origin}/dashboard/billing?status=cancel`,
            client_reference_id: user,
            "metadata[user_id]": user,
            "metadata[attempt]": row.id,
            "subscription_data[metadata][user_id]": user,
            ...(email ? { customer_email: email } : {}),
          });
      const verify = (value: unknown) => {
        const session = identity.parse(value);
        if (
          (row.session && row.session !== session.id) ||
          session.metadata.attempt !== row.id ||
          session.client_reference_id !== user ||
          session.metadata.user_id !== user ||
          session.livemode !== /^[sr]k_live_/.test(input.secret)
        )
          throw Error("Unverified session");
        return session;
      };
      const session = verify(raw);
      if (session.status === "complete" && (!row.canceled || session.subscription !== row.canceled))
        return { state: "confirming" };
      if (session.status !== "open") {
        prior = row.id;
        continue;
      }
      // A verified address can change while an earlier hosted checkout is
      // still payable. Never reopen it or disclose its previous address.
      const addressChanged = session.customer_email?.toLowerCase() !== email?.toLowerCase();
      if (addressChanged && !row.session) return unavailable;
      if (!same || addressChanged) {
        if (replace !== row.id) {
          return {
            state: "replace",
            prior: row.id,
            plan: row.plan,
            ...(addressChanged ? { addressChanged: true as const } : {}),
          };
        }
        const closed = verify(await request(input, `/${session.id}/expire`, `expire-${row.id}`));
        if (closed.status !== "expired") return unavailable;
        prior = row.id;
        continue;
      }
      const quote = hostedOffer.parse(raw);
      const { price } = quote.line_items.data[0];
      if (
        price.id !== row.price ||
        price.unit_amount !== amount ||
        quote.amount_subtotal !== amount ||
        !new URL(quote.url).pathname.endsWith("/" + session.id) ||
        quote.expires_at <= Date.now() / 1000
      )
        return unavailable;
      const done = await persist(row.id, session.id);
      if (done.state === "subscribed") return { state: "subscribed" };
      if (done.state !== "saved") return { state: "changed" };
      return { state: "open", url: quote.url };
    }
    return unavailable;
  } catch {
    // No provider payloads, billing URLs or validation inputs in responses.
    return unavailable;
  }
}

export async function verifiedPortal(
  response: Response,
  secret: string,
  customer: string,
  returnUrl: string,
) {
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  try {
    const session = z
      .object({
        object: z.literal("billing_portal.session"),
        customer: z.literal(customer),
        return_url: z.literal(returnUrl),
        livemode: z.literal(/^[sr]k_live_/.test(secret)),
        url: z.string().regex(/^https:\/\/billing\.stripe\.com\/(?:p\/)?session[/?]\S+$/),
      })
      .parse(JSON.parse(await boundedText(response, 65536)));
    return { url: session.url };
  } catch {
    return null;
  }
}
