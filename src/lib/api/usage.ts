// The one way a keyed call is metered.
//
// The row is what is billed, what the quota counts and what the North Star is counted from, so a
// row the database refuses must not vanish. supabase-js answers { error } instead of throwing,
// which is how a refused insert used to pass in silence on every route.
//
// A product is not released until its receipt is confirmed.
import type { TablesInsert } from "@/integrations/supabase/types";
import { attemptOnly, type EnvelopeStamp } from "@/lib/api/meter";

export type MeteredCall = {
  deliveryId: string;
  userId: string;
  keyId: string;
  tool: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  stamp: EnvelopeStamp;
  references?: Array<{ request_id: string; legibility_id: string | null }>;
};

function usageRow(c: MeteredCall): TablesInsert<"usage_events"> {
  const delivered = c.status === 200;
  const stamp = delivered ? c.stamp : attemptOnly(c.stamp);
  return {
    delivery_id: c.deliveryId,
    user_id: c.userId,
    api_key_id: c.keyId,
    tool: c.tool,
    endpoint: c.endpoint,
    cached: stamp.cached,
    status: c.status,
    cost_usd: stamp.cost_usd,
    latency_ms: c.latencyMs,
    request_id: stamp.request_id,
    confidence: stamp.confidence,
    product_returned: stamp.product_returned,
    billable: stamp.billable,
    domain: stamp.domain,
    envelope_hash: stamp.envelope_hash,
    calibration_version: stamp.calibration_version,
    method: stamp.method,
    meta: {
      worker_cost_complete: stamp.worker_cost_complete,
      ...(stamp.legibility_id ? { legibility_id: stamp.legibility_id } : {}),
      ...(delivered && c.references ? { reads: c.references } : {}),
    },
  };
}

type Receipt = {
  delivery_id: string | null;
  billable: boolean;
  status: number;
  envelope_hash: string | null;
};
type Answer = { data: Receipt | null; error: { code?: string } | null; status: number };
const columns = "delivery_id,billable,status,envelope_hash";

/** A request can commit before a 502, a malformed gateway response or a
 * transport error. Read back the unique delivery before a bounded retry.
 * No retry gets a new delivery ID, including after a connection reset.
 */
export async function recordUsage(call: MeteredCall): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const row = usageRow(call);
  const matches = (answer: Answer, expected: 200 | 201) =>
    answer.status === expected &&
    !answer.error &&
    answer.data?.delivery_id === call.deliveryId &&
    answer.data.billable === row.billable &&
    answer.data.status === call.status &&
    answer.data.envelope_hash === row.envelope_hash;
  async function attempt(insert: boolean): Promise<Answer> {
    try {
      const table = supabaseAdmin.from("usage_events");
      return insert
        ? await table.insert(row).select(columns).single()
        : await table.select(columns).eq("delivery_id", call.deliveryId).maybeSingle();
    } catch {
      return { error: { code: "no_answer" }, status: 0, data: null };
    }
  }
  async function write() {
    let code = "no_answer";
    for (let tries = 0; tries < 2; tries++) {
      const answer = await attempt(true);
      if (matches(answer, 201)) return true;
      code = answer.error?.code || "no_receipt";
      if (matches(await attempt(false), 200)) return true;
      if (code === "P0101" || code === "P0102" || code === "P0103" || code === "P0104") break;
    }
    console.error("[usage] receipt unconfirmed", {
      route: call.endpoint,
      tool: call.tool,
      request_id: row.request_id,
      code: /^[A-Za-z0-9_]{1,24}$/.test(code) ? code : "unknown",
    });
    return false;
  }
  const touch = async () =>
    supabaseAdmin
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", call.keyId);
  const [confirmed] = await Promise.all([write(), touch().catch(() => null)]);
  return confirmed;
}
