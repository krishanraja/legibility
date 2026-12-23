import type { WorkerEnvelope } from "@/lib/api/worker-result";

/** Full wire contract. The caller chooses its real selector, so a test cannot
 * accidentally exercise a price against an unrelated barcode or another URL.
 */
export function sampleRead(
  input: WorkerEnvelope["input"],
  {
    title = "Wool Runner",
    price = null,
    cached = false,
    confidence = 0.92,
    at = new Date().toISOString(),
  }: {
    title?: string;
    price?: number | null;
    cached?: boolean;
    confidence?: number;
    at?: string;
  } = {},
): WorkerEnvelope {
  const url = input.gtin ? null : (input.url ?? "https://shop.example/products/wool");
  const method = cached ? "cache" : input.gtin ? "barcode" : "jsonld";
  return {
    request_id: "req_abc",
    input,
    product: {
      title,
      brand: "Allbirds",
      gtin: input.gtin ?? null,
      attributes: {},
      price:
        price === null
          ? null
          : { low: price, high: price, currency: "USD", n_sources: 1, as_of: at },
      availability: "unknown",
      url,
    },
    field_confidence: {
      title: 0.92,
      brand: 0.92,
      ...(input.gtin ? { gtin: 0.92 } : {}),
      ...(price !== null ? { priceLow: 0.92, priceHigh: 0.92, currency: 0.92 } : {}),
    },
    confidence,
    method,
    sources: [{ method, url: cached ? null : url, fetched_at: at }],
    cost_usd: cached ? 0.0002 : 0.004,
    cached,
    as_of: at,
    calibration_version: "iso-63-2026-07-05",
    legibility_id: !input.name && confidence >= 0.7 ? "lg_" + "a".repeat(27) : null,
  };
}
export const sampleCode = { gtin: "8076800195057" };

/** A successful service-only readback. Fault cases use a real mock RPC separately. */
export function cacheReply(args: Record<string, unknown>) {
  const snapshot = args._snapshot as {
    legibility_id: string;
    source_url?: string | null;
    product?: { url?: string | null };
    sources?: { url?: string | null }[];
  } | null;
  const source = snapshot?.source_url ?? snapshot?.sources?.[0]?.url ?? snapshot?.product?.url;
  return {
    status: 200,
    error: null,
    data: snapshot
      ? {
          state: "ready",
          legibility_id: snapshot.legibility_id,
          ...(source ? { source_url: source } : {}),
        }
      : { state: "clear", legibility_id: null },
  };
}
