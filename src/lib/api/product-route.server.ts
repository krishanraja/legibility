import { APP_ORIGIN } from "@/config/product";
import { validateApiKey } from "@/integrations/supabase/api-keys.server";
import { entitlementCheck, quotaBlockedBody } from "@/integrations/supabase/entitlement.server";
import { rateCheck, rateHeaders } from "@/integrations/supabase/rate-limit.server";
import { firstProductToken } from "./attribution";
import { requestJson } from "./bounded-json";
import { composeBrief } from "./brief";
import { priceDelta } from "./price-delta";
import {
  readProduct,
  readError,
  selector,
  selectorError,
  workerConfig,
  type ReadResult,
  type SingleTool,
} from "./product-read.server";
import { reserveRead, UNCERTAIN_USAGE } from "./read-receipt";
import { sealRead } from "./seal.server";
import { recordUsage } from "./usage";
import { comparison } from "./worker-result";

type Tool = SingleTool | "compare_products";
function json(body: unknown, status: number, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "cache-control": "no-store", "content-type": "application/json" },
  });
}
function compare(urls: string[], results: ReadResult[]) {
  // The batch is one unit. Do not point a successful read at a different
  // domain, or let a high-scoring null outrank a delivered product.
  const successful = results.filter((r) => r.status === 200);
  const best = successful.reduce((winner, r) => {
    if (r.stamp.billable !== winner.stamp.billable) return r.stamp.billable ? r : winner;
    return r.envelope.confidence > winner.envelope.confidence ? r : winner;
  }, successful[0]);
  const cost_usd = Number(results.reduce((sum, r) => sum + r.stamp.cost_usd, 0).toFixed(6));
  const cached = successful.some((r) => r.envelope.cached);
  const items = results.map(({ envelope: e, status, error }, i) => ({
    url: e?.input.url ?? urls[i],
    status,
    error,
    title: e?.product?.title ?? null,
    brand: e?.product?.brand ?? null,
    model: e?.product?.model ?? null,
    sku: e?.product?.sku ?? null,
    mpn: e?.product?.mpn ?? null,
    gtin: e?.product?.gtin ?? null,
    price: e?.product?.price ?? null,
    availability: e?.product?.availability ?? null,
    confidence: e?.confidence ?? 0,
    field_confidence: e?.field_confidence ?? null,
    calibration_version: e?.calibration_version ?? null,
    cost_usd: e?.cost_usd ?? null,
    method: e?.method ?? null,
    request_id: e?.request_id ?? null,
    legibility_id: e?.legibility_id ?? null,
    as_of: e?.as_of ?? null,
    sources: e?.sources ?? [],
    cached: e?.cached ?? false,
  }));
  // A single price has zero spread under the existing contract. Count the
  // cleaned, priced inputs so a caller can distinguish this from a tie.
  const pricedUrls = new Set(items.filter((i) => i.price).map((i) => i.url));
  const partial = successful.length < urls.length;
  const delta =
    partial && items.filter((i) => i.price).length < 2
      ? { price_delta: null, price_delta_reason: "incomplete_comparison" }
      : priceDelta(items);
  const stamp = {
    ...(best ?? results[0]).stamp,
    cost_usd,
    cached,
    worker_cost_complete: results.every((r) => r.stamp.worker_cost_complete),
  };
  const status = best ? 200 : 502;
  const response = {
    input: { urls: items.map((i) => i.url) },
    items,
    priced_url_count: pricedUrls.size,
    ...delta,
    cost_usd,
    cached,
    partial,
    request_id: stamp.request_id,
    legibility_id: stamp.legibility_id,
    ...(best
      ? {}
      : readError(
          results.every((row) => row.error === "offer_unverified")
            ? "offer_unverified"
            : "upstream_unavailable",
        )),
  };
  return { status, stamp, response };
}

export async function handleProduct(request: Request, tool: Tool) {
  const config = workerConfig();
  if (!config)
    return json(
      {
        error: "external_worker_not_configured",
        message: "The reader is temporarily unavailable.",
      },
      503,
    );
  const auth = request.headers.get("authorization");
  const principal = await validateApiKey(
    auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null,
    {
      client: firstProductToken(request.headers.get("user-agent")),
    },
  );
  if (!principal)
    return json(
      { error: "unauthorized", message: "Provide a valid lgk_ API key as a Bearer token." },
      401,
    );
  const rate = await rateCheck(principal.userId);
  const headers = rateHeaders(rate);
  const retryKey = request.headers.get("idempotency-key");
  let blocked: Response | null = null;
  if (!rate.allowed) {
    blocked = json(
      { error: "rate_limited", message: "Rate limit exceeded. Try again shortly." },
      429,
      { ...headers, "retry-after": String(rate.reset) },
    );
  } else {
    const ent = await entitlementCheck(principal.userId);
    if (!ent.allowed)
      blocked = json(quotaBlockedBody(ent, `${APP_ORIGIN}/dashboard/billing`), 402, headers);
  }
  if (blocked && retryKey === null) return blocked;
  let raw: unknown;
  try {
    raw = await requestJson(request);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const started = Date.now();
  const usage = { ...principal, tool, endpoint: `/api/v1/${tool}` };
  const admit = async (input: object, count: number) => {
    const r = await reserveRead(principal, usage.endpoint, input, retryKey, count, !!blocked);
    if (blocked && !r.ok && r.status === 429) return blocked;
    if (!r.ok)
      return json(r.body, r.status, r.retry ? { ...headers, "retry-after": r.retry } : headers);
    return r.deliveryId;
  };
  if (tool === "compare_products") {
    const parsed = comparison.safeParse(raw);
    if (!parsed.success)
      return json(
        {
          error: "invalid_request",
          message: selectorError(raw, "Provide an array of 2 to 5 public product URLs."),
        },
        422,
        headers,
      );
    const { urls } = parsed.data;
    const deliveryId = await admit(parsed.data, urls.length);
    if (typeof deliveryId !== "string") return deliveryId;
    const results = await Promise.all(urls.map((url) => readProduct(config, { url })));
    const { status, stamp, response } = compare(urls, results);
    const references = results.flatMap(({ envelope: e, stamp: s }) =>
      e && s.billable ? [{ request_id: e.request_id, legibility_id: e.legibility_id }] : [],
    );
    if (
      !(await recordUsage({
        ...usage,
        deliveryId,
        references,
        status,
        stamp,
        latencyMs: Date.now() - started,
      }))
    )
      return json(UNCERTAIN_USAGE, 503, headers);
    return json(response, status, headers);
  }
  const input = selector(tool, raw);
  if (!input)
    return json(
      {
        error: "invalid_request",
        message: selectorError(raw, "Check the product selector and any confidence threshold."),
      },
      422,
      headers,
    );
  const deliveryId = await admit(input, 1);
  if (typeof deliveryId !== "string") return deliveryId;
  const { status, envelope, error, stamp } = await readProduct(config, input);
  if (
    !(await recordUsage({ ...usage, deliveryId, status, stamp, latencyMs: Date.now() - started }))
  )
    return json(UNCERTAIN_USAGE, 503, headers);
  if (!envelope) return json(readError(error, !!input.name), status, headers);
  const receipt = await sealRead(envelope, principal.userId);
  return json(
    {
      ...envelope,
      ...(tool === "brief_product" ? { brief: composeBrief(envelope) } : {}),
      ...(receipt ? { receipt } : {}),
    },
    status,
    headers,
  );
}
