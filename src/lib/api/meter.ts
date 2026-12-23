import { createHash } from "node:crypto";
import { validateWorkerResult, type WorkerInput, type WorkerEnvelope } from "./worker-result";

export type EnvelopeStamp = {
  request_id: string | null;
  legibility_id: string | null;
  confidence: number | null;
  product_returned: boolean | null;
  billable: boolean;
  domain: string | null;
  envelope_hash: string;
  calibration_version: string | null;
  method: string | null;
  cost_usd: number;
  worker_cost_complete: boolean;
  cached: boolean;
};

// A declined or failed call still has a cost, cache state and audit hash.
// It has no delivered observation to identify, score or report against.
export function attemptOnly(stamp: EnvelopeStamp): EnvelopeStamp {
  return {
    ...stamp,
    request_id: null,
    legibility_id: null,
    confidence: null,
    product_returned: null,
    billable: false,
    calibration_version: null,
    method: null,
  };
}

function domainFor(input: WorkerInput) {
  if (typeof input.url === "string") {
    try {
      return new URL(input.url).hostname;
    } catch {
      return null;
    }
  }
  if (typeof input.gtin === "string") return "gtin:";
  if (typeof input.name === "string") return "name:";
  return null;
}

// Parse once. Only the validated, scrubbed envelope can be served or charged.
// Keep a hash for diagnostics. A failed read has no product observation,
// whereas a valid null has an explicit observation of no product.
export function assessResponse(text: string, input: WorkerInput, status = 200) {
  let raw: unknown = null;
  if (status === 200) {
    try {
      raw = JSON.parse(text);
    } catch {
      /* Invalid JSON is a shape failure. */
    }
  }
  const result = validateWorkerResult(raw, input);
  const e: WorkerEnvelope | null = result.ok ? result.envelope : null;
  const attempt = "attempt" in result ? result.attempt : e;
  const stamp: EnvelopeStamp = {
    request_id: e?.request_id ?? null,
    legibility_id: e?.legibility_id ?? null,
    confidence: e?.confidence ?? null,
    product_returned: e ? e.product !== null : null,
    billable: !!e?.product && e.confidence >= 0.7,
    domain: domainFor(input),
    envelope_hash: createHash("sha256").update(text).digest("hex"),
    calibration_version: e?.calibration_version ?? null,
    method: e?.method ?? null,
    // The ledger stores the sum of known estimates. Missing is not free.
    cost_usd: attempt?.cost_usd ?? 0,
    worker_cost_complete: attempt !== null,
    cached: attempt?.cached ?? false,
  };
  return { result, stamp };
}
