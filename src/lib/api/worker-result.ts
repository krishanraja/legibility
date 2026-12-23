import { z } from "zod";
import { isPageMessage, pathOptions, supportsName, supportsOptions } from "./product-identity";
import {
  cleanPage,
  hasStorefrontSelection,
  isPublicPage,
  privateReference,
  publicReference,
  validGtin,
} from "./public-reference";

// The worker's seven-day product cache and the weekly site index have separate clocks.
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const GATE = 0.7;
const CACHE_COST = 0.0002;
const method = z.enum([
  "jsonld",
  "opengraph",
  "shopify",
  "woocommerce",
  "microdata",
  "barcode",
  "render",
  "cache",
]);
const instant = z.iso.datetime({ offset: true }).max(40);
const score = z.number().min(0).max(1);
const plain = z.string().regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u);
const text = (max: number) => plain.max(max).trim().min(1);
const token = z.string().regex(/^[a-z0-9][a-z0-9._:-]{0,95}$/i);
const page = z.string().refine(isPublicPage);

// Retail currency codes are explicit because runtime locale lists also accept
// withdrawn codes and non-currencies. Review on ISO 4217 changes.
const currencies = new Set(
  `
  AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD
  CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS
  GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF
  KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK
  MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR
  SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS
  UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG
`
    .trim()
    .split(/\s+/),
);
// Even for currencies with four decimal places, keep minor units within the safe integer range.
export const amount = z
  .number()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER / 10000);
export const currency = z.string().refine((s) => currencies.has(s));
const price = z.strictObject({
  low: amount,
  high: amount,
  currency,
  as_of: instant,
  n_sources: z.int().min(1).max(8),
});
const gtin = z.string().refine(validGtin);
// Validate before making any upstream request, including a paid lookup.
const query = plain
  .trim()
  .min(2)
  .max(512)
  .refine((name) => !privateReference(name));
const publicPage = page
  .transform(publicReference)
  .refine((url) => !hasStorefrontSelection(new URL(url)));
export const comparison = z.strictObject({ urls: z.array(publicPage).min(2).max(5) });
export const single = z
  .strictObject({
    url: publicPage.optional(),
    gtin: gtin.optional(),
    name: query.optional(),
    min_confidence: score.optional(),
  })
  .refine((v) => [v.url, v.gtin, v.name].filter(Boolean).length === 1);

const identity = text(256).nullish();
const attribute = text(128).refine(
  (key) => !["__proto__", "prototype", "constructor"].includes(key),
);
const product = z.strictObject({
  title: text(512).regex(/[\p{L}\p{N}]/u),
  brand: identity,
  model: identity,
  gtin: gtin.nullish(),
  sku: identity,
  mpn: identity,
  category: identity,
  attributes: z
    .record(attribute, z.union([text(512), z.number(), z.boolean()]))
    .refine((a) => Object.keys(a).length <= 64),
  price: price.nullable(),
  availability: z.enum(["in_stock", "out_of_stock", "preorder", "discontinued", "unknown"]),
  url: page.nullish(),
  reviews: z
    .strictObject({ rating: z.number().min(0).max(5), count: z.int().nonnegative() })
    .nullish(),
});
const fields = z.enum([
  "title",
  "brand",
  "model",
  "gtin",
  "sku",
  "mpn",
  "category",
  "priceLow",
  "priceHigh",
  "currency",
  "availability",
  "rating",
  "reviewCount",
]);
const response = z.strictObject({
  request_id: z.string().regex(/^req_[a-z0-9_-]{1,96}$/i),
  input: z
    .strictObject({
      url: page.optional(),
      gtin: z
        .string()
        .regex(/^\d{8,14}$/)
        .optional(),
      name: plain
        .max(512)
        .refine((s) => s.trim().length >= 2)
        .optional(),
    })
    .refine((v) => [v.url, v.gtin, v.name].filter(Boolean).length === 1),
  product: product.nullable(),
  field_confidence: z.partialRecord(fields, score),
  confidence: score,
  method,
  sources: z.array(z.strictObject({ method, url: page.nullish(), fetched_at: instant })).max(8),
  // Defensive ceiling above all current methods, including a four-candidate name lookup.
  cost_usd: z.number().nonnegative().max(1),
  cached: z.boolean(),
  as_of: instant,
  calibration_version: token.nullable(),
  legibility_id: z
    .string()
    .regex(/^lg_[a-z0-9_-]{27}$/i)
    .nullable(),
  reason: z.literal("takedown").optional(),
});
export type WorkerEnvelope = z.infer<typeof response>;
export type WorkerInput = {
  url?: unknown;
  gtin?: unknown;
  name?: unknown;
  min_confidence?: unknown;
};
type WorkerResult =
  | { ok: true; envelope: WorkerEnvelope }
  | {
      ok: false;
      reason: "shape" | "input" | "freshness" | "provenance" | "confidence";
    }
  | {
      ok: false;
      reason: "identity" | "price";
      attempt: Pick<WorkerEnvelope, "cost_usd" | "cached">;
    };

function hasProvenance(e: WorkerEnvelope) {
  const { method, sources, cached, cost_usd: cost, input, legibility_id: id } = e;
  // No candidates, a provider outage and a takedown can all produce clean nulls.
  if (!sources.length) {
    if (
      e.product ||
      cached ||
      id ||
      e.calibration_version ||
      e.confidence ||
      Object.keys(e.field_confidence).length
    )
      return false;
    if (e.reason === "takedown") return method === "cache" && !input.name && cost === CACHE_COST;
    return method === "render";
  }
  if (
    e.reason ||
    !e.calibration_version ||
    !e.field_confidence.title ||
    !sources.some((s) => s.method === method)
  )
    return false;
  if (cached) {
    return (
      method === "cache" &&
      !input.name &&
      !!id &&
      cost === CACHE_COST &&
      sources.length === 1 &&
      !sources[0].url &&
      e.confidence >= GATE
    );
  }
  if (id && (input.name || !e.product || e.confidence < GATE)) return false;
  if (input.gtin) {
    return (
      sources.length <= 2 && sources.every((s) => s.method === "barcode" && !s.url) && cost > 0
    );
  }
  if (cost <= 0 || new Set(sources.map((s) => s.method)).size !== sources.length) return false;
  return sources.every(
    (s) => s.method !== "cache" && s.method !== "barcode" && !!s.url && s.url === sources[0].url,
  );
}

function hasIdentity(e: WorkerEnvelope, p: NonNullable<WorkerEnvelope["product"]>) {
  const { input, field_confidence: f } = e;
  if (isPageMessage(p)) return false;
  for (const key of ["brand", "model", "gtin", "sku", "mpn", "category"] as const) {
    if (p[key] && !f[key]) return false;
  }
  if (p.availability !== "unknown" && !f.availability) return false;
  if (p.reviews && (!f.rating || (p.reviews.count && !f.reviewCount))) return false;
  if (input.gtin) {
    // Each provider supplies both the requested GTIN and a title. Different
    // support for those two fields flags contradictory identities in a merge.
    return p.gtin === input.gtin && !p.url && !p.price && f.title === f.gtin;
  }
  if (!p.url || hasStorefrontSelection(new URL(p.url)) || !supportsOptions(p.url, p)) return false;
  const source = e.sources[0].url;
  if (input.name) return source === p.url && supportsName(input.name, p);
  // The worker may retain the original product URL while citing a redirected
  // page. Allow an http upgrade or www alias, but keep variant selectors intact.
  const item = (url: string) => url.replace(/^https?:\/\/(?:www\.)?/i, "");
  if (item(p.url) !== item(input.url!)) return false;
  if (!source) return true;
  return matchesCitation(input.url!, source);
}

// Cache records are a second trust boundary. Apply the same URL and variant
// checks as a live citation before using a stored destination for policy.
export function matchesCitation(request: string, source: string) {
  if (!page.safeParse(source).success || source !== cleanPage(source)) return false;
  const cited = new URL(source);
  const requested = new URL(cleanPage(request));
  if (hasStorefrontSelection(cited) || hasStorefrontSelection(requested)) return false;
  return (
    (cited.protocol === "https:" || requested.protocol === "http:") &&
    cited.host.replace(/^www\./, "") === requested.host.replace(/^www\./, "") &&
    cited.search === requested.search &&
    (cited.pathname === requested.pathname ||
      pathOptions(cited).toString() === pathOptions(requested).toString())
  );
}

function hasPriceSupport(e: WorkerEnvelope, p: NonNullable<WorkerEnvelope["product"]>) {
  const { price: band } = p;
  const f = e.field_confidence;
  if (!band) return !f.priceLow && !f.priceHigh;
  if (band.low > band.high || !f.priceLow || !f.priceHigh || !f.currency) return false;
  if (!e.cached && band.n_sources !== e.sources.length) return false;
  // The worker combines method priors for agreement on each field. If it
  // claims every source backs the band, both amounts and the currency must
  // have the same support as the title that every candidate supplied.
  // A cache hit exposes just one cache record, but keeps the original scores.
  return (
    band.n_sources === 1 ||
    (f.priceLow === f.priceHigh && f.priceLow === f.currency && f.priceLow === f.title)
  );
}

/** Validate the complete HTTP 200 body before exposing or metering any field.
 * A schema-valid response cannot prove offer dates or terms discarded upstream.
 * The failure code is safe to count. Never log validation errors or raw input.
 */
export function validateWorkerResult(
  value: unknown,
  input: WorkerInput,
  now: number = Date.now(),
): WorkerResult {
  const result = response.safeParse(value);
  if (!result.success) return { ok: false, reason: "shape" };
  const e = result.data;
  const gate = score.safeParse(input.min_confidence === undefined ? GATE : input.min_confidence);
  if (
    e.input.url !== input.url ||
    e.input.gtin !== input.gtin ||
    e.input.name !== input.name ||
    !gate.success
  )
    return { ok: false, reason: "input" };
  const observed = Date.parse(e.as_of);
  const age = now - observed;
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    age >= MAX_AGE ||
    e.sources.some((s) => Date.parse(s.fetched_at) !== observed) ||
    (e.product?.price && Date.parse(e.product.price.as_of) !== observed)
  )
    return { ok: false, reason: "freshness" };
  // Work only on Zod's parsed copy, including the echoed request and citations.
  if (e.input.url) e.input.url = cleanPage(e.input.url);
  if (e.product?.url) e.product.url = cleanPage(e.product.url);
  for (const source of e.sources) if (source.url) source.url = cleanPage(source.url);
  if (!hasProvenance(e)) return { ok: false, reason: "provenance" };
  const passed = e.confidence >= gate.data;
  if (e.sources.length && passed !== (e.product !== null))
    return { ok: false, reason: "confidence" };
  if (e.product) {
    // The worker already processed the request. A withheld product consumes
    // no customer allowance. Keep only the validated cost and cache flag.
    const attempt = { cost_usd: e.cost_usd, cached: e.cached };
    if (!hasIdentity(e, e.product)) return { ok: false, reason: "identity", attempt };
    if (!hasPriceSupport(e, e.product)) return { ok: false, reason: "price", attempt };
  }
  // PostgREST uses +00:00 for the same instant the worker labels with Z.
  // Keep stable timestamps on a cache hit as well as the original response.
  e.as_of = new Date(observed).toISOString();
  for (const source of e.sources) source.fetched_at = new Date(source.fetched_at).toISOString();
  if (e.product?.price) e.product.price.as_of = new Date(e.product.price.as_of).toISOString();
  return { ok: true, envelope: e };
}
