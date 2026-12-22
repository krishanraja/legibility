// The one way a keyed call is metered.
//
// The row is what is billed, what the quota counts and what the North Star is counted from, so a
// row the database refuses must not vanish. supabase-js answers { error } instead of throwing,
// which is how a refused insert used to pass in silence on every route.
//
// Metering still never fails the caller's response: they have already been served.
import type { TablesInsert } from "@/integrations/supabase/types";
import type { EnvelopeStamp } from "@/lib/api/meter";

export type MeteredCall = {
  userId: string;
  keyId: string;
  tool: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  stamp: EnvelopeStamp;
};

type InsertAnswer = { error: { code?: string } | null; status?: number };

function usageRow(c: MeteredCall): TablesInsert<"usage_events"> {
  return {
    user_id: c.userId,
    api_key_id: c.keyId,
    tool: c.tool,
    endpoint: c.endpoint,
    cached: c.stamp.cached,
    status: c.status,
    cost_usd: c.stamp.cost_usd,
    latency_ms: c.latencyMs,
    request_id: c.stamp.request_id,
    confidence: c.stamp.confidence,
    product_returned: c.stamp.product_returned,
    billable: c.stamp.billable,
    domain: c.stamp.domain,
    envelope_hash: c.stamp.envelope_hash,
    calibration_version: c.stamp.calibration_version,
    method: c.stamp.method,
  };
}

/**
 * Whether trying again is safe. A database that answered with a refusal stored nothing. One that
 * never answered (status 0) may have stored the row, and a second insert would bill it twice.
 */
function refused(a: InsertAnswer): boolean {
  return a.error !== null && a.status !== 0;
}

/**
 * Write the usage row and touch the key. Awaited by the caller: serverless freezes the function
 * after the response, so a write left running is a write lost. Returns whether the row is stored.
 */
export async function recordUsage(call: MeteredCall): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const row = usageRow(call);
  const insert = async (): Promise<InsertAnswer> => {
    try {
      return await supabaseAdmin.from("usage_events").insert(row);
    } catch (e) {
      return { error: { code: (e as Error).name }, status: 0 };
    }
  };
  const touch = async () =>
    supabaseAdmin
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", call.keyId);

  // The key's last_used_at is a display field: its failure says nothing about the row.
  let [answer] = await Promise.all([insert(), touch().catch(() => null)]);
  if (refused(answer)) answer = await insert();
  if (!answer.error) return true;
  console.error("[usage] row not stored", {
    route: call.endpoint,
    tool: call.tool,
    request_id: call.stamp.request_id,
    code: answer.error.code || "no_answer",
  });
  return false;
}
