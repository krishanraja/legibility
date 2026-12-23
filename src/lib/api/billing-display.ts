// Stripe sends the minor unit. ISK and UGX still use two decimal places
// in the API even though neither currency circulates in fractional units.
export function invoiceAmount(minor: number, code: string) {
  const currency = code.toUpperCase();
  const digits =
    currency === "ISK" || currency === "UGX"
      ? 2
      : new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
          .maximumFractionDigits!;
  return (minor / 10 ** digits).toFixed(digits) + " " + currency;
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

// The same numeric fields back the public card, signed-in billing view
// and checkout. Free stops at the quota despite its legacy rate column.
export function checkoutTerms(plan: {
  id: string;
  included_calls: number;
  overage_cents_per_call: number;
  rate_per_sec: number;
}) {
  return {
    included: plan.included_calls,
    overageMicros: plan.id === "free" ? 0 : Math.round(plan.overage_cents_per_call * 10000),
    perMinute: plan.rate_per_sec * 60,
  };
}

// Use the same sliding-window budget that checkout validates.
export function planRate(terms: { perMinute: number }) {
  return `${terms.perMinute.toLocaleString("en-US")} calls/min per account`;
}

export function overagePrice(micros: number) {
  return usd.format(micros / 1_000_000);
}

// NUMERIC(8,4) cents means up to six places in dollars. Preserve a half
// cent on Growth. This is a comparison at today's rate, never an invoice.
export function extraUse(
  grant: { plan_id: string; used_billable: number; included_calls: number },
  plan?: { id: string; included_calls: number; overage_cents_per_call: number } | null,
) {
  const count = grant.used_billable - grant.included_calls;
  if (count <= 0 || !["starter", "growth"].includes(grant.plan_id)) return null;
  if (
    !plan ||
    plan.id !== grant.plan_id ||
    plan.included_calls !== grant.included_calls ||
    !Number.isFinite(plan.overage_cents_per_call) ||
    plan.overage_cents_per_call <= 0
  )
    return { count, estimate: null };
  const rate = Math.round(plan.overage_cents_per_call * 10000);
  const micros = rate * count;
  if (!Number.isSafeInteger(micros) || rate <= 0) return { count, estimate: null };
  return { count, estimate: overagePrice(micros) };
}
