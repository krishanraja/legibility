import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import { assertPermitted, RobotsDisallowedError } from "./permitted-page";
import { matchesCitation, type WorkerEnvelope } from "./worker-result";

const result = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.enum(["clear", "takedown", "unconfirmed"]),
    legibility_id: z.null(),
    source_url: z.string().optional(),
  }),
  z.strictObject({
    state: z.literal("ready"),
    source_url: z.string().optional(),
    legibility_id: z.string().regex(/^lg_[A-Za-z0-9_-]{27}$/),
  }),
]);
type Authority =
  | { ok: true; id: string | null; source?: string }
  | { ok: false; error: "source_restricted" | "source_unconfirmed" };
const denied = { ok: false, error: "source_restricted" } as const;
const unknown = { ok: false, error: "source_unconfirmed" } as const;
const clear = { ok: true, id: null } as const;

// The worker's v1 cache key is narrower than the display scrubber. Removing
// an absent search parameter can change percent encoding and select another row.
function urlKey(page: string) {
  const u = new URL(page);
  u.hash = "";
  for (const key of [...u.searchParams.keys()]) {
    if (/^(utm_|mc_)|^(fbclid|gclid|ref|_ga|igshid)$/i.test(key)) u.searchParams.delete(key);
  }
  return "url:" + u.href;
}

async function verify(
  key: string,
  quote?: WorkerEnvelope,
  requested?: string,
  history = false,
): Promise<Authority> {
  if (quote && !quote.legibility_id) return unknown;
  const source = quote?.sources[0]?.url ?? null;
  const rpc = requested ? "verify_product_source" : "verify_product_cache";
  const { status, data, error } = await supabaseAdmin.rpc(rpc, {
    _cache_key: key,
    _snapshot: quote
      ? {
          ...(requested ? { history, source_url: source } : {}),
          product: quote.product,
          field_confidence: quote.field_confidence,
          confidence: quote.confidence,
          calibration_version: quote.calibration_version,
          as_of: quote.as_of,
          cached: quote.cached,
          method: quote.method,
          legibility_id: quote.legibility_id,
        }
      : null,
  });
  const parsed = result.safeParse(data);
  if (status !== 200 || error || !parsed.success) return unknown;
  const row = parsed.data;
  if (row.state === "takedown") return denied;
  const bound = row.source_url;
  if (bound !== undefined && (!requested || !matchesCitation(requested, bound))) return unknown;
  if (!quote) return row.state === "clear" ? { ...clear, source: bound } : unknown;
  if (requested && (!bound || (!quote.cached && bound !== source))) return unknown;
  if (row.state !== "ready" || (quote.cached && quote.legibility_id !== row.legibility_id))
    return unknown;
  return { ok: true, id: row.legibility_id, source: bound };
}

// Check known targets before the worker and bind the answer again afterwards.
// A name resolution can only reveal its candidate and citation after discovery.
// The worker still has to enforce policy on every intermediate fetch.
export async function checkSource(
  input: WorkerEnvelope["input"],
  envelope?: WorkerEnvelope,
  purpose: "read" | "history" = "read",
  permittedSource?: string,
): Promise<Authority> {
  try {
    const direct = input.url ? urlKey(input.url) : input.gtin ? "gtin:" + input.gtin : null;
    const quote = envelope?.product && envelope.confidence >= 0.7 ? envelope : undefined;
    const answer: Authority = direct
      ? await verify(direct, quote, input.url, purpose === "history")
      : clear;
    if (!answer.ok) return answer;
    if (!envelope) {
      if (input.url) await assertPermitted(input.url);
      if (answer.source && answer.source !== input.url) await assertPermitted(answer.source);
      return answer;
    }
    // The worker exposes only a cache timestamp on a hit. The private
    // binding supplies the validated destination for this observation.
    const cited = new Set([
      answer.source,
      envelope.product?.url,
      ...envelope.sources.map((s) => s.url),
    ]);
    for (const page of cited) {
      if (!page) continue;
      const key = urlKey(page);
      if (key === direct) continue;
      const check = await verify(key);
      if (!check.ok) return check;
      if (purpose === "read" && page !== permittedSource) await assertPermitted(page);
    }
    return answer;
  } catch (error) {
    return error instanceof RobotsDisallowedError ? denied : unknown;
  }
}
