import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { ReadFailure } from "@/components/ReadFailure";
import { invoiceAmount, checkoutTerms, overagePrice, planRate } from "@/lib/api/billing-display";
import { measuredRows } from "@/lib/api/internal-accounts";
import { browserClient } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { signInDestination } from "@/components/auth/destination";
import { useCheckout } from "@/hooks/use-checkout";

function BillingPage() {
  const { user } = useAuth();
  const id = user?.id;
  const read = useCallback(
    async ({ signal }: { signal: AbortSignal }) => {
      if (!id) throw new Error("Session unavailable.");
      const supabase = await browserClient();
      const [subscriptions, offers, bills] = await Promise.all([
        supabase
          .from("subscriptions")
          .select("plan_id,status,cancel_at_period_end,stripe_customer_id", { count: "exact" })
          .eq("user_id", id)
          .retry(false)
          .abortSignal(signal),
        supabase
          .from("plans")
          .select(
            "id,name,price_cents,included_calls,overage_cents_per_call,rate_per_sec,stripe_price_id",
            {
              count: "exact",
            },
          )
          .eq("active", true)
          .order("sort_order")
          .retry(false)
          .abortSignal(signal),
        supabase
          .from("invoices")
          .select("id,amount_cents,currency,status,hosted_url,created_at", { count: "exact" })
          .eq("user_id", id)
          .order("created_at", { ascending: false })
          .limit(12)
          .retry(false)
          .abortSignal(signal),
      ]);
      const subs = measuredRows(subscriptions),
        plans = measuredRows(offers),
        invoices = measuredRows(bills, 12);
      if (
        !subs ||
        subs.length > 1 ||
        !plans ||
        !plans.some((p) => p.id === "free") ||
        new Set(plans.map((p) => p.id)).size !== plans.length ||
        !plans.every(
          (p) =>
            ["free", "starter", "growth"].includes(p.id) &&
            p.name === p.id[0].toUpperCase() + p.id.slice(1) &&
            Number.isSafeInteger(p.rate_per_sec) &&
            p.rate_per_sec > 0 &&
            Number.isFinite(p.overage_cents_per_call) &&
            p.overage_cents_per_call >= 0 &&
            Number.isSafeInteger(p.price_cents) &&
            (p.id === "free"
              ? p.price_cents === 0
              : p.price_cents > 0 && p.overage_cents_per_call > 0) &&
            Number.isSafeInteger(p.included_calls) &&
            p.included_calls > 0,
        ) ||
        !invoices ||
        bills.count === null ||
        !invoices.every(
          (iv) =>
            Number.isSafeInteger(iv.amount_cents) &&
            iv.amount_cents >= 0 &&
            /^[a-z]{3}$/i.test(iv.currency) &&
            Number.isFinite(Date.parse(iv.created_at)) &&
            typeof iv.status === "string" &&
            !!iv.status.trim() &&
            (iv.hosted_url === null || typeof iv.hosted_url === "string"),
        ) ||
        (subs[0] &&
          (!["active", "trialing", "past_due", "canceled", "incomplete"].includes(subs[0].status) ||
            !plans.some((p) => p.id === subs[0].plan_id)))
      ) {
        throw new Error("Incomplete billing information.");
      }
      return { sub: subs[0], plans, invoices, total: bills.count };
    },
    [id],
  );
  const { data, loading, reload } = useDashboardRead(read);
  const checkout = useCheckout();
  const busy = checkout.busy;
  const query = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const status = query.get("status");
  const selection = signInDestination("/dashboard/billing", query);

  if (loading) return <p role="status">Loading billing…</p>;
  if (!data)
    return (
      <>
        <h1 className="font-display text-4xl">Billing</h1>
        <ReadFailure retry={reload}>We could not verify your subscription or invoices.</ReadFailure>
      </>
    );
  const { sub, plans, invoices, total } = data;
  const active = sub && (sub.status === "active" || sub.status === "trialing");
  const currentPlan = active ? sub.plan_id : "free";
  const hasSubscription =
    sub?.stripe_customer_id && sub.status !== "canceled" && sub.plan_id !== "free";

  // A plan choice survives the magic link, but only the explicit button
  // can initiate checkout. Existing subscribers keep the normal management view.
  const requested = !hasSubscription && plans.find((p) => p.id === selection);
  const offers = requested ? [requested, ...plans.filter((p) => p.id !== requested.id)] : plans;
  const displayName = (id: string) => plans.find((plan) => plan.id === id)?.name;
  const needsHelp = sub?.status === "past_due" || sub?.status === "incomplete";
  return (
    <div data-feedback>
      <h1 className="font-display text-4xl">Billing</h1>
      <p aria-live="polite" className="mt-3 text-muted-foreground">
        Your current plan is <span className="text-foreground">{displayName(currentPlan)}</span>.
        {active && sub.cancel_at_period_end
          ? " Your subscription ends at the close of this billing period."
          : ""}
        {sub?.status && !active
          ? ` Your ${displayName(sub.plan_id)} subscription is ${sub.status.replaceAll("_", " ")}.`
          : ""}
        {needsHelp && " Review your payment method in Manage billing, then refresh this page."}{" "}
        <a href="/dashboard/usage" className="underline">
          Check your allowance
        </a>
      </p>

      {requested && (
        <p className="mt-3 text-sm text-muted-foreground">
          Review {requested.name} below. Your plan stays the same until checkout is confirmed.
        </p>
      )}
      {sub?.stripe_customer_id && (
        <div className="mt-6">
          <button
            onClick={checkout.manage}
            disabled={busy !== null}
            className="min-h-11 rounded-sm border border-hairline px-4 py-2 font-mono text-sm hover:border-signal disabled:opacity-50"
          >
            {busy === "portal" ? "opening…" : "Manage billing"}
          </button>
        </div>
      )}

      {(status === "success" || status === "cancel") && (
        <div
          role="status"
          className="mt-4 rounded-md border border-hairline bg-surface p-4 text-sm text-foreground"
        >
          {status === "cancel"
            ? "You left checkout. Choose the same plan to resume it if it is still open."
            : "You returned from checkout. Plan changes appear here once confirmed."}{" "}
          <button
            className="min-h-11 underline"
            onClick={() => {
              checkout.clear();
              void reload();
            }}
          >
            Refresh billing
          </button>
        </div>
      )}
      {checkout.message}
      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        {offers.map((p) => {
          const isCurrent = p.id === currentPlan;
          const terms = checkoutTerms(p);
          return (
            <div
              key={p.id}
              className={`rounded-md border bg-surface p-5 ${isCurrent ? "border-signal" : "border-hairline"}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl">{p.name}</h2>
                <div className="font-mono text-sm text-muted-foreground">
                  ${(p.price_cents / 100).toFixed(p.price_cents % 100 === 0 ? 0 : 2)}/mo
                </div>
              </div>
              <div className="mt-2 text-sm text-muted-foreground">
                <p>{p.included_calls.toLocaleString("en-US")} trusted reads</p>
                <p>{planRate(terms)}</p>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {p.id === "free"
                  ? "No card required. Reads stop at the limit."
                  : `${overagePrice(terms.overageMicros)} per additional trusted read.`}
              </p>
              <div className="mt-4">
                {isCurrent ? (
                  <span className="font-mono text-xs uppercase tracking-widest text-signal">
                    Current plan
                  </span>
                ) : p.id === "free" || hasSubscription ? null : !p.stripe_price_id ? (
                  <span className="text-sm text-muted-foreground">Checkout unavailable</span>
                ) : (
                  <button
                    onClick={() => {
                      void checkout.start(p.id as "starter" | "growth", p.price_cents, terms);
                    }}
                    disabled={busy !== null}
                    aria-label={`Subscribe to ${p.name}`}
                    className="min-h-11 rounded-sm bg-signal px-4 py-2 font-mono text-sm text-background disabled:opacity-50"
                  >
                    {busy === p.id
                      ? "redirecting…"
                      : currentPlan === "free"
                        ? `Subscribe to ${p.name}`
                        : `Switch to ${p.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="mt-12 font-display text-2xl">Invoices</h2>
      {total > invoices.length && (
        <p className="mt-2 text-sm">
          Showing the latest {invoices.length} of {total} invoices.
        </p>
      )}
      <div className="mt-4 space-y-2">
        {invoices.length === 0 ? (
          <div className="font-mono text-xs text-muted-foreground">No invoices yet.</div>
        ) : (
          invoices.map((iv) => {
            const amount = invoiceAmount(iv.amount_cents, iv.currency);
            const date = new Date(iv.created_at).toLocaleDateString();
            return (
              <div
                key={iv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-4 py-3 font-mono text-xs"
              >
                <span>{date}</span>
                <span>
                  {amount} · {iv.status}
                </span>
                {iv.hosted_url?.startsWith("https://invoice.stripe.com/") ? (
                  <a
                    href={iv.hosted_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View invoice for ${amount} dated ${date}, ${iv.status}. Opens in a new tab.`}
                    className="inline-flex min-h-11 items-center text-signal underline"
                  >
                    View invoice
                  </a>
                ) : (
                  <span className="text-muted-foreground">{"·"}</span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/dashboard/billing")({
  component: BillingPage,
});
