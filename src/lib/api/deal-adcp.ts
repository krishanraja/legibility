// The advertising agents' rulebook, turned into lines deal-match.ts can compare.
//
// AdCP (the Ad Context Protocol) 3.3 says in fixed fields whose count decides a bill, how far
// apart two counts may be and when a count is final. It then stops: "A structured dispute task
// does not exist in 3.2 and is not scheduled for it." The caller sends the messages both agents
// already hold, unchanged: the confirmed order, the seller's delivery report and the buyer's
// usage report. Fields we do not use are dropped here and never stored.
import { z } from "zod";
import { amount, currency, instant, name, units } from "./deal-lines";
import type { Facts, Terms } from "./deal-match";

const period = z.object({ start: instant, end: instant });
const vendor = z.object({ domain: name });

const FLOORS = ["viewability", "completion_rate", "brand_safety", "attention_score"] as const;

const terms = z.object({
  billing_measurement: z
    .object({
      vendor,
      max_variance_percent: z.number().min(0).lt(100).optional(),
      measurement_window: name.optional(),
      finalization_deadline_hours: z.int().min(0).max(100_000).optional(),
    })
    .optional(),
  makegood_policy: z.object({ available_remedies: z.array(name).max(10) }).optional(),
});

const orderedPackage = z.object({
  package_id: name,
  budget: amount.optional(),
  impressions: units.optional(),
  pricing_option_id: name.optional(),
  measurement_terms: terms.optional(),
  performance_standards: z
    .array(
      z.object({ metric: z.enum([...FLOORS, "ivt"]), threshold: z.number().min(0).max(1), vendor }),
    )
    .max(20)
    .optional(),
});

const deliveredPackage = z.object({
  package_id: name,
  impressions: units.optional(),
  conversions: units.optional(),
  pricing_model: name.optional(),
  rate: amount.optional(),
  is_final: z.boolean().optional(),
  finalized_at: instant.optional(),
  measurement_window: name.optional(),
  viewability: z
    .object({ vendor: vendor.optional(), viewable_rate: z.number().min(0).max(1).optional() })
    .optional(),
});

const usageRecord = z.object({
  media_buy_id: name.optional(),
  package_id: name.optional(),
  pricing_option_id: name.optional(),
  impressions: units.optional(),
  conversions: units.optional(),
  currency,
  final: z.boolean().optional(),
  finalized_at: instant.optional(),
  measurement_window: name.optional(),
});

const order = z.object({
  media_buy_id: name,
  currency,
  packages: z.array(orderedPackage).min(1).max(100),
});
/** What the two agents settled that the rulebook's order has no field for. */
const agreed = z.strictObject({
  /** Whose report carries the count the terms name. A counter's domain alone cannot say. */
  deciding_count: z.enum(["seller", "buyer"]).optional(),
  /** The price of each package. A confirmed order names a price list entry, not its price. */
  prices: z
    .array(z.strictObject({ package_id: name, pricing_model: name, rate: amount }))
    .max(100)
    .optional(),
  window_closes_at: instant.optional(),
});
/** The confirmed order, as the seller's get_media_buys returns it. */
export const adcpOrder = z.strictObject({ order, agreed: agreed.optional() });

/** The two reports, as get_media_buy_delivery returns one and report_usage sends the other. */
export const adcpReports = z.strictObject({
  delivery: z.object({
    reporting_period: period,
    media_buy_deliveries: z
      .array(
        z.object({
          media_buy_id: name,
          is_final: z.boolean().optional(),
          finalized_at: instant.optional(),
          by_package: z.array(deliveredPackage).max(100),
        }),
      )
      .max(100),
  }),
  usage: z.object({ reporting_period: period, usage: z.array(usageRecord).max(1000) }).optional(),
  bill: z
    .array(z.strictObject({ package_id: name, amount }))
    .max(100)
    .optional(),
});

/** A deal that cannot be compared as sent, with what to send to put it right. */
export class DealProblem extends Error {}

/** The two ways of pricing for which both agents' messages carry the count. */
const COUNTED = {
  cpm: { unit: "impressions", per: 1000 },
  cpa: { unit: "conversions", per: 1 },
} as const;
const isCounted = (model: string): model is keyof typeof COUNTED => Object.hasOwn(COUNTED, model);

/** The order's terms, one entry for each package. */
export function adcpTerms({ order, agreed }: z.infer<typeof adcpOrder>): Terms[] {
  return order.packages.map((ordered) => {
    const id = ordered.package_id;
    const price = agreed?.prices?.find((p) => p.package_id === id);
    // Almost every order between agents is priced by the thousand, so an order that names no
    // price is read that way, and its missing price is one of the points left open.
    const model = price?.pricing_model ?? "cpm";
    if (!isCounted(model))
      throw new DealProblem(
        `${id} is priced by "${model}". Only cpm and cpa can be compared: they are the two whose count both agents report.`,
      );
    const billing = ordered.measurement_terms?.billing_measurement;
    return {
      line: id,
      ...COUNTED[model],
      rate: price?.rate ?? null,
      currency: order.currency,
      budget: ordered.budget ?? null,
      promised: (model === "cpm" && ordered.impressions) || null,
      // The rulebook's default: with no party named, the seller's count decides.
      decides: billing ? (agreed?.deciding_count ?? null) : "seller",
      counter: billing?.vendor.domain ?? null,
      tolerancePercent: billing?.max_variance_percent ?? null,
      window: billing?.measurement_window ?? null,
      windowClosesAt: agreed?.window_closes_at ?? null,
      deadlineHours: billing?.finalization_deadline_hours ?? null,
      remedies: ordered.measurement_terms?.makegood_policy?.available_remedies ?? [],
      standards: (ordered.performance_standards ?? []).map(({ metric, threshold, vendor }) => ({
        metric,
        threshold,
        ceiling: metric === "ivt",
        countedBy: vendor.domain,
      })),
    };
  });
}

/** The latest word: a final report replaces an earlier one, and a later final one replaces both. */
const latest = <T extends { final?: boolean; finalized_at?: string }>(records: T[]) =>
  records.reduce<T | null>((best, next) => {
    if (!best) return next;
    if (!!best.final !== !!next.final) return next.final ? next : best;
    return Date.parse(next.finalized_at ?? "") < Date.parse(best.finalized_at ?? "") ? best : next;
  }, null);

/** The parts of an order needed again when the reports come: which order, and which package. */
export const orderKey = z.object({
  media_buy_id: name,
  currency,
  packages: z.array(z.object({ package_id: name, pricing_option_id: name.optional() })).max(100),
});

/** What the two reports and the bill say about each package of one order. */
export function adcpFacts(
  order: z.infer<typeof orderKey>,
  terms: Terms[],
  { delivery, usage, bill }: z.infer<typeof adcpReports>,
): Facts[] {
  const row = delivery.media_buy_deliveries.find((d) => d.media_buy_id === order.media_buy_id);
  if (!row)
    throw new DealProblem(`The delivery report has no row for the order ${order.media_buy_id}.`);
  const records = (usage?.usage ?? []).filter((r) => r.media_buy_id === order.media_buy_id);
  if (records.some((r) => r.currency !== order.currency))
    throw new DealProblem("The usage report and the order are in different currencies.");

  /** A usage record has no package field, so on a larger order it needs one of two others. */
  const packageOf = (record: (typeof records)[number]) => {
    if (order.packages.length === 1) return order.packages[0].package_id;
    const matching = order.packages.filter((p) =>
      record.package_id
        ? p.package_id === record.package_id
        : record.pricing_option_id && p.pricing_option_id === record.pricing_option_id,
    );
    if (matching.length !== 1)
      throw new DealProblem(
        "The order has several packages and a usage record does not say which it is for. Add package_id to each usage record.",
      );
    return matching[0].package_id;
  };
  const placed = records.map((record) => ({ record, package: packageOf(record) }));

  return terms.map(({ line, per, standards }): Facts => {
    const unit = per === 1 ? "conversions" : "impressions";
    const delivered = row.by_package.find((p) => p.package_id === line);
    const model = delivered?.pricing_model;
    if (model && (!isCounted(model) || COUNTED[model].unit !== unit))
      throw new DealProblem(
        `The seller's report prices ${line} by "${model}", and the terms were read as a price by the ${unit === "conversions" ? "conversion" : "thousand impressions"}. Put the price both sides agreed in agreed.prices.`,
      );
    const sold = delivered?.[unit];
    const report = latest(
      placed.flatMap((p) => (p.package === line && p.record[unit] !== undefined ? [p.record] : [])),
    );
    const seen = delivered?.viewability;
    // A share only counts when the measurer the terms name is the one that took it.
    const viewable = standards.some(
      (s) => s.metric === "viewability" && s.countedBy === seen?.vendor?.domain,
    );
    return {
      counts: {
        seller:
          delivered && sold !== undefined
            ? {
                units: sold,
                final: delivered.is_final ?? row.is_final ?? false,
                finalizedAt: delivered.finalized_at ?? row.finalized_at ?? null,
                window: delivered.measurement_window ?? null,
                ...delivery.reporting_period,
              }
            : null,
        buyer: report && {
          units: report[unit]!,
          final: report.final ?? false,
          finalizedAt: report.finalized_at ?? null,
          window: report.measurement_window ?? null,
          ...usage!.reporting_period,
        },
      },
      reportedRate: delivered?.rate ?? null,
      periodEnd: delivery.reporting_period.end,
      measured:
        viewable && seen?.viewable_rate !== undefined ? { viewability: seen.viewable_rate } : {},
      billed: bill?.find((b) => b.package_id === line)?.amount ?? null,
    };
  });
}
