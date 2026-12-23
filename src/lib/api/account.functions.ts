import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { extraUse } from "./billing-display";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const period = z.tuple([
  z.object({
    calls: z.int().nonnegative(),
    cached_calls: z.int().nonnegative(),
    live_calls: z.int().nonnegative(),
    cost_usd: z.number().nonnegative(),
  }),
]);

// Keep the two reporting windows explicit. A trial can start mid-month.
// The monthly RPC runs with the visitor's authenticated token and uses auth.uid().
export const getMyUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { entitlementCheck } = await import("@/integrations/supabase/entitlement.server");
    const [result, grant] = await Promise.all([
      context.supabase.rpc("usage_current_period", { _user_id: context.userId }),
      entitlementCheck(context.userId),
    ]);
    const parsed = period.safeParse(result.data);
    if (result.status !== 200 || result.error || !parsed.success)
      throw new Error("Usage unavailable.");
    const [month] = parsed.data;
    if (month.cached_calls + month.live_calls !== month.calls) throw new Error("Usage incomplete.");
    let extra = extraUse(grant);
    if (extra) {
      const { data, error, status } = await context.supabase
        .from("plans")
        .select("id,included_calls,overage_cents_per_call")
        .eq("id", grant.plan_id)
        .retry(false)
        .single();
      if (status === 200 && !error) extra = extraUse(grant, data);
    }
    return { month, grant, extra };
  });
