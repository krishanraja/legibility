import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import {
  createCheckoutSession,
  createEvidenceCheckout,
  createPortalSession,
} from "@/lib/api/billing.functions";
import { type checkoutTerms, overagePrice } from "@/lib/api/billing-display";
import { revealFeedback } from "@/lib/reveal-feedback";

const label = { starter: "Starter", growth: "Growth" };
type Plan = keyof typeof label;
type Direct = "portal" | "evidence" | "evidence-portal";
type Quote = { plan: Plan; amount: number; terms: ReturnType<typeof checkoutTerms> };
type Notice = {
  message: string;
  switchTo?: Quote & { prior: string; previous: Plan };
};
const feedback = {
  changed: "Billing changed in another tab. Refresh your billing page before choosing a plan.",
  pending: "Another checkout is starting. Check your other tab or try again in two minutes.",
  confirming:
    "Your checkout has finished. Wait for payment confirmation and refresh billing before paying again.",
  subscribed: "You already have a subscription. Manage it from your billing page.",
  unavailable:
    "Checkout could not open. Check the current price, allowance and overage on the billing page before trying again.",
};

export function useCheckout() {
  const { user } = useAuth();
  const flight = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<Plan | Direct | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // The request can finish on the server after a sign-out elsewhere.
  // The old screen must never navigate a new visitor to that private URL.
  useEffect(() => {
    setNotice(null);
    setBusy(null);
    return () => {
      flight.current?.abort();
      flight.current = null;
    };
  }, [user?.id]);

  async function open(action: Direct | (Quote & { replace?: string })) {
    if (!user || flight.current) return;
    const controller = new AbortController();
    flight.current = controller;
    const { signal } = controller;
    setBusy(typeof action === "string" ? action : action.plan);
    setNotice(null);
    try {
      if (action === "evidence") {
        const result = await createEvidenceCheckout({ signal });
        if (signal.aborted) return;
        if (result.state === "open") window.location.assign(result.url);
        else setNotice({ message: result.message });
        return;
      }
      if (typeof action === "string") {
        const plan = action === "portal" ? "api" : "evidence";
        const result = await createPortalSession({ data: { plan }, signal });
        if (!signal.aborted) window.location.assign(result.url);
        return;
      }
      const { plan, amount, terms } = action;
      const result = await createCheckoutSession({ data: action, signal });
      if (signal.aborted) return;
      if (result.state === "open") {
        window.location.assign(result.url);
        return;
      }
      if (result.state === "replace") {
        const previous = label[result.plan];
        setNotice({
          message: result.addressChanged
            ? `Your open ${previous} checkout uses a different email address. Close it before starting a new checkout.`
            : result.plan === plan
              ? `Your open ${previous} checkout has different terms. Review the new terms before replacing it.`
              : `You have a ${previous} checkout open. Choose ${previous} to resume it, or close it here to switch plans.`,
          switchTo: { plan, amount, terms, prior: result.prior, previous: result.plan },
        });
      } else setNotice({ message: feedback[result.state] });
    } catch {
      if (!signal.aborted)
        setNotice({
          message:
            action === "evidence"
              ? "Checkout could not open. Nothing was charged. Try again shortly."
              : typeof action === "string"
                ? "We could not open the billing portal. Try again shortly."
                : feedback.unavailable,
        });
    } finally {
      if (!signal.aborted) {
        flight.current = null;
        setBusy(null);
      }
    }
  }
  const start = (plan: Plan, amount: number, terms: Quote["terms"], replace?: string) =>
    open({ plan, amount, terms, replace });
  const change = notice?.switchTo;
  const message = notice && (
    <div
      role="alert"
      tabIndex={-1}
      ref={revealFeedback}
      className="mt-4 wrap-anywhere border-[3px] border-destructive p-4"
    >
      <p>{notice.message}</p>
      {change && (
        <>
          <p className="mt-2">
            {label[change.plan]} includes {change.terms.included.toLocaleString("en-US")} trusted
            reads a month. Each extra read costs {overagePrice(change.terms.overageMicros)}.
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 text-left font-semibold underline"
            onClick={() => start(change.plan, change.amount, change.terms, change.prior)}
          >
            Close {label[change.previous]} checkout and open {label[change.plan]} at{" "}
            {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
              change.amount / 100,
            )}{" "}
            a month
          </button>
        </>
      )}
    </div>
  );
  return {
    start,
    manage: () => open("portal"),
    subscribeToEvidence: () => open("evidence"),
    manageEvidence: () => open("evidence-portal"),
    busy,
    message,
    clear: () => setNotice(null),
  };
}
