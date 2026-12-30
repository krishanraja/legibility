import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { ReadFailure } from "@/components/ReadFailure";
import { invoiceAmount, checkoutTerms, overagePrice, planRate } from "@/lib/api/billing-display";
import { measuredRows } from "@/lib/api/internal-accounts";
import { getEvidenceState } from "@/lib/api/billing.functions";
import { browserClient } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { signInDestination } from "@/components/auth/destination";
import { useCheckout } from "@/hooks/use-checkout";
import { buttonVariants } from "@/components/ui/button";

const EVIDENCE_STATUS = {
  active: "Your evidence subscription is active.",
  past_due: "Your last payment did not go through. Update your card in Manage evidence billing.",
  incomplete: "Your payment is not finished, so the subscription has not started.",
  canceled: "Your evidence subscription has ended.",
} as const;

/** The evidence subscription: what it is, whether it is open, and the one step that applies. */
function EvidencePlan({ checkout }: { checkout: ReturnType<typeof useCheckout> }) {
  const read = useCallback(
    ({ signal }: { signal: AbortSignal }) => getEvidenceState({ signal }),
    [],
  );
  const { data, loading, reload } = useDashboardRead(read);
  const live = data?.status === "active" || data?.status === "past_due";
  return (
    <section className="mt-10 border-[3px] border-ink p-4 sm:p-6">
      <h2>Evidence record subscription</h2>
      <p className="price-line">
        $299 <small className="text-lg font-[430] tracking-normal">a month</small>
      </p>
      <p className="mt-3 max-w-[38em]">
        For teams that need dated, signed records of what shop pages showed, to answer card disputes
        and audits.
      </p>
      {loading && (
        <p role="status" className="mt-4">
          Checking your subscription…
        </p>
      )}
      {!loading && !data && (
        <ReadFailure retry={reload}>We could not check your evidence subscription.</ReadFailure>
      )}
      {data && (
        <>
          {data.status && <p className="mt-4 font-[650]">{EVIDENCE_STATUS[data.status]}</p>}
          {!live && !data.open && (
            <p className="mt-4 max-w-[38em]">
              It is not open yet, so nobody can be charged. The free check works today.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            {!live && data.open && (
              <button
                onClick={() => void checkout.subscribeToEvidence()}
                disabled={checkout.busy !== null}
                className={buttonVariants({ variant: "gold" })}
              >
                {checkout.busy === "evidence" ? "Opening checkout…" : "Subscribe for $299 a month"}
              </button>
            )}
            {data.manageable && (
              <button
                onClick={() => void checkout.manageEvidence()}
                disabled={checkout.busy !== null}
                className={buttonVariants({ variant: "outline" })}
              >
                {checkout.busy === "evidence-portal" ? "Opening…" : "Manage evidence billing"}
              </button>
            )}
            {!live && !data.open && (
              <a href="/check" className={buttonVariants()}>
                Check a page
              </a>
            )}
          </div>
        </>
      )}
    </section>
  );
}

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
  const evidenceReturn = query.get("evidence");
  const selection = signInDestination("/dashboard/billing", query);

  if (loading) return <p role="status">Loading billing…</p>;
  if (!data)
    return (
      <>
        <h1>Billing</h1>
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
      <h1>Billing</h1>
      <p aria-live="polite" className="mt-3 max-w-2xl">
        Your current plan for product reads is <strong>{displayName(currentPlan)}</strong>.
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

      {(evidenceReturn === "success" || evidenceReturn === "cancel") && (
        <p role="status" className="mt-4 bg-surface p-4">
          {evidenceReturn === "cancel"
            ? "You left checkout, so nothing was charged. You can start again below."
            : "You returned from checkout. The evidence subscription shows as active once Stripe confirms the payment."}
        </p>
      )}
      {checkout.message}
      <EvidencePlan checkout={checkout} />

      <h2 className="mt-12">Plans for reading products by software</h2>
      {requested && (
        <p className="mt-3 text-muted-foreground">
          Review {requested.name} below. Your plan stays the same until checkout is confirmed.
        </p>
      )}
      {sub?.stripe_customer_id && (
        <div className="mt-6">
          <button
            onClick={checkout.manage}
            disabled={busy !== null}
            className={buttonVariants({ variant: "outline" })}
          >
            {busy === "portal" ? "opening…" : "Manage billing"}
          </button>
        </div>
      )}

      {(status === "success" || status === "cancel") && (
        <div role="status" className="mt-4 bg-surface p-4">
          {status === "cancel"
            ? "You left checkout. Choose the same plan to resume it if it is still open."
            : "You returned from checkout. Plan changes appear here once confirmed."}{" "}
          <button
            className="min-h-11 font-semibold underline"
            onClick={() => {
              checkout.clear();
              void reload();
            }}
          >
            Refresh billing
          </button>
        </div>
      )}
      <div className="account-plans mt-8">
        {offers.map((p) => {
          const isCurrent = p.id === currentPlan;
          const terms = checkoutTerms(p);
          return (
            <div key={p.id} className="account-plan">
              <h2>{p.name}</h2>
              <div className="account-figure whitespace-nowrap">
                ${(p.price_cents / 100).toFixed(p.price_cents % 100 === 0 ? 0 : 2)}
                <small>/mo</small>
              </div>
              <div>
                <p>{p.included_calls.toLocaleString("en-US")} trusted reads</p>
                <p>{planRate(terms)}</p>
                <p>
                  {p.id === "free"
                    ? "No card required. Reads stop at the limit."
                    : `${overagePrice(terms.overageMicros)} per additional trusted read.`}
                </p>
              </div>
              <div>
                {isCurrent ? (
                  <span className="label-line">Current plan</span>
                ) : p.id === "free" || hasSubscription ? null : !p.stripe_price_id ? (
                  <span className="text-muted-foreground">Checkout unavailable</span>
                ) : (
                  <button
                    onClick={() => {
                      void checkout.start(p.id as "starter" | "growth", p.price_cents, terms);
                    }}
                    disabled={busy !== null}
                    aria-label={`Subscribe to ${p.name}`}
                    className={buttonVariants({
                      variant: requested && requested.id === p.id ? "gold" : "default",
                    })}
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

      <h2 className="mt-12">Invoices</h2>
      {total > invoices.length && (
        <p className="mt-2">
          Showing the latest {invoices.length} of {total} invoices.
        </p>
      )}
      <div className="rows mt-4 tabular-nums">
        {invoices.length === 0 ? (
          <div className="text-muted-foreground">No invoices yet.</div>
        ) : (
          invoices.map((iv) => {
            const amount = invoiceAmount(iv.amount_cents, iv.currency);
            const date = new Date(iv.created_at).toLocaleDateString();
            return (
              <div
                key={iv.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 sm:grid-cols-[9rem_minmax(0,1fr)_auto]"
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
                    className="inline-flex min-h-11 items-center font-semibold underline"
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
