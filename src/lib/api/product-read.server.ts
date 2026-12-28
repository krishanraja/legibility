import { checkSource } from "./product-authority.server";
import { boundedText } from "./bounded-json";
import { assessResponse, attemptOnly, type EnvelopeStamp } from "./meter";
import {
  cleanPage,
  hasStorefrontSelection,
  isPublicPage,
  VARIANT_MESSAGE,
} from "./public-reference";
import { single, validateWorkerResult, type WorkerEnvelope } from "./worker-result";

export type WorkerConfig = { url: string; token: string };
export function workerConfig(): WorkerConfig | null {
  const url = process.env.LEGIBILITY_EXTRACTOR_URL;
  const token = process.env.LEGIBILITY_EXTRACTOR_TOKEN;
  return url && token ? { url, token } : null;
}

export type SingleTool = "read_product" | "brief_product" | "resolve_product";
type Selector = WorkerEnvelope["input"] & { min_confidence?: number };
export function selector(tool: SingleTool, raw: unknown): Selector | null {
  const parsed = single.safeParse(raw);
  if (!parsed.success) return null;
  if (tool === "read_product" && parsed.data.name) return null;
  if (tool === "resolve_product" && !parsed.data.name) return null;
  return parsed.data;
}
export function selectorError(raw: unknown, fallback: string): string {
  if (!raw || typeof raw !== "object") return fallback;
  const selected = (url: unknown) =>
    typeof url === "string" && isPublicPage(url) && hasStorefrontSelection(new URL(url));
  if ("url" in raw && selected(raw.url)) return VARIANT_MESSAGE;
  if ("urls" in raw && Array.isArray(raw.urls) && raw.urls.length <= 5 && raw.urls.some(selected))
    return "One of these links selects a variant we can’t verify. Use read_product with its exact barcode before comparing.";
  return fallback;
}
export type ReadResult = {
  stamp: EnvelopeStamp;
} & (
  | { status: 200; envelope: WorkerEnvelope; snapshot: WorkerEnvelope; error: null }
  | {
      status: 403 | 422 | 502;
      envelope: null;
      error:
        | "source_restricted"
        | "source_unconfirmed"
        | "offer_unverified"
        | "search_unavailable"
        | "invalid_request"
        | "upstream_unavailable"
        | "invalid_worker_result";
    }
);

// A normalised price can omit the original sign, currency or offer dates.
// During a hold, withhold the whole priced result. Silently stripping the
// field would still charge the caller for a different answer.
export const pricedReadsHeld = () => process.env.LEGIBILITY_HOLD_PRICED_RESULTS === "true";
const holdOffer = (envelope: WorkerEnvelope) => pricedReadsHeld() && !!envelope.product?.price;

// The worker intentionally omits the page from cache hits. Publish the
// destination only after the database has matched this exact observation
// and the source checks have passed. Keep the original method and instant.
// A fresh response, a barcode or a null result needs no extra citation.
function citeCache(snapshot: WorkerEnvelope, destination?: string): WorkerEnvelope {
  if (!snapshot.cached || !snapshot.product || !destination) return snapshot;
  return {
    ...snapshot,
    sources: snapshot.sources.map((source) => ({ ...source, url: destination })),
  };
}

// Only the HTTP 200 JSON contract is a product answer. Never replay arbitrary
// worker bodies, credentials, redirects or diagnostics through a public API.
export async function readProduct(config: WorkerConfig, input: Selector): Promise<ReadResult> {
  function withheld(
    error: "source_restricted" | "source_unconfirmed" | "offer_unverified" | "search_unavailable",
    stamp: EnvelopeStamp,
  ): ReadResult {
    return {
      error,
      status: error === "source_restricted" ? 403 : 502,
      envelope: null,
      stamp: attemptOnly(stamp),
    };
  }
  const preflight = await checkSource(input);
  if (!preflight.ok) {
    // No dispatch, so there is no missing worker estimate.
    return withheld(preflight.error, {
      ...assessResponse("", input, 502).stamp,
      worker_cost_complete: true,
    });
  }
  let status = 502;
  let text = "";
  let search: string | null = null;
  try {
    const res = await fetch(config.url, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.token}` },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(input.name ? 30000 : 25000),
    });
    status = res.status;
    search = res.headers.get("x-legibility-search");
    if (
      status === 200 &&
      res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json"
    ) {
      text = await boundedText(res, 512 * 1024);
    } else {
      await res.body?.cancel();
    }
  } catch {
    status = 502;
  }
  const { result, stamp } = assessResponse(text, input, status);
  // The worker sends the same empty answer for "no such product" and "the search did not answer",
  // and says which in a header. Without the header, an empty answer is read as a miss, as before.
  if (result.ok && input.name && !result.envelope.product && search) {
    // Only a value of the shape the worker uses reaches the log. The caller is not told which.
    console.error("[product] search failed", /^[a-z0-9_]{1,24}$/.test(search) ? search : "other");
    return withheld("search_unavailable", stamp);
  }
  if (result.ok) {
    const grant = await checkSource(input, result.envelope, "read", preflight.source);
    if (!grant.ok) return withheld(grant.error, stamp);
    if (holdOffer(result.envelope)) return withheld("offer_unverified", stamp);
    const snapshot = { ...result.envelope, legibility_id: grant.id };
    return {
      status: 200,
      snapshot,
      envelope: citeCache(snapshot, grant.source),
      error: null,
      stamp: { ...stamp, legibility_id: grant.id },
    };
  }
  if (status === 422) return { status: 422, envelope: null, error: "invalid_request", stamp };
  if (status === 200) console.error("[product] invalid worker result", result.reason);
  return {
    status: 502,
    envelope: null,
    error: status === 200 ? "invalid_worker_result" : "upstream_unavailable",
    stamp,
  };
}

export function readError(reason: NonNullable<ReadResult["error"]>, searched = false) {
  if (reason === "invalid_worker_result" && searched)
    return {
      error: reason,
      message:
        "We could not verify this name match. Try read_product with the exact product URL or barcode. No trusted read was counted.",
    };
  if (reason === "search_unavailable")
    return {
      error: reason,
      message:
        "The name search did not answer, so we do not know whether this product exists. Try read_product with the exact product URL or barcode. No trusted read was counted.",
    };
  if (reason === "source_restricted")
    return {
      error: reason,
      message: "This source does not allow a read. No trusted read was counted.",
    };
  if (reason === "offer_unverified")
    return {
      error: reason,
      message:
        "We could not verify the offer. Check the price and terms with the seller. No trusted read was counted.",
    };
  if (reason === "source_unconfirmed")
    return {
      error: reason,
      message:
        "We could not confirm access or a current product record. No trusted read was counted.",
    };
  if (reason === "invalid_request")
    return { error: reason, message: "The reader could not use that input." };
  return {
    error: reason,
    message:
      reason === "invalid_worker_result"
        ? "We could not verify the product response. Check the selected item and size with the seller. No trusted read was counted."
        : "The product reader did not respond successfully. Try again shortly.",
  };
}

/** Restoring an account's saved report is not a fresh fetch or a billable read.
 * Verify the exact selection, observation window, persisted facts and takedowns
 * again. Never call the store or silently replace the report with a newer one.
 */
export async function reviewSavedRead(
  input: unknown,
  snapshot: unknown,
): Promise<{ ok: true; envelope: WorkerEnvelope } | { ok: false; message: string }> {
  const requested = selector("read_product", input);
  const incomplete = {
    ok: false,
    message: "We could not verify this saved report. Run a new test.",
  } as const;
  if (!requested) return incomplete;
  // The displayed echo normalises the query. The actual cache key must retain
  // the caller's spelling (e.g. a space encoded as %20 instead of +).
  const result = validateWorkerResult(
    snapshot,
    requested.url ? { url: cleanPage(requested.url) } : requested,
  );
  if (!result.ok)
    return result.reason === "freshness"
      ? {
          ok: false,
          message: "This saved result has expired. Run a new test for a current reading.",
        }
      : incomplete;
  const authority = await checkSource(requested, result.envelope, "history");
  if (!authority.ok && authority.error === "source_restricted")
    return {
      ok: false,
      message:
        "This product has been removed or its source is restricted. You can test another product.",
    };
  if (!authority.ok || authority.id !== result.envelope.legibility_id)
    return {
      ok: false,
      message:
        "We could not confirm that the saved result still matches the product record. Reload to check again or run a new test.",
    };
  if (holdOffer(result.envelope))
    return {
      ok: false,
      message:
        "We could not verify the offer in this saved report. Check the price and terms with the seller.",
    };
  return { ok: true, envelope: citeCache(result.envelope, authority.source) };
}
