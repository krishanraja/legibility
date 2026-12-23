// PLAN P2.4: monthly quota + cost fuse, enforced BEFORE the worker call so a free
// account cannot run unbounded real-cost extractions (closes audit P1-1). Fails SAFE: on an
// RPC error nobody is let through unmetered, and nobody is told their quota is used up. The
// route answers 503 with retry-after (src/lib/api/unavailable.ts).
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { TRIAL_USED_UP_MESSAGE } from "@/lib/api/trial";
import { confirmedLookup } from "@/lib/api/unavailable";

// Match entitlement_check and reserve_product_read. The Free plan has a
// fixed fuse. Trial grants have their own positive fuse, which this reply
// does not include. The database rechecks it when reserving the read.
const FREE_COST_FUSE_CENTS = 3000;
const entitlement = z
  .object({
    allowed: z.boolean(),
    reason: z.enum(["ok", "quota_exceeded", "cost_fuse", "trial_used_up"]),
    plan_id: z.enum(["free", "trial", "starter", "growth"]),
    included_calls: z.int().positive(),
    used_billable: z.int().nonnegative(),
    cost_spent_cents: z.number().nonnegative(),
  })
  .refine((e) => {
    if (e.allowed !== (e.reason === "ok")) return false;
    if (e.plan_id === "starter" || e.plan_id === "growth") return e.allowed;
    const full = e.used_billable >= e.included_calls;
    if (e.plan_id === "trial") {
      if (e.allowed) return !full;
      return e.reason === "trial_used_up" && (full || e.cost_spent_cents > 0);
    }
    if (full) return e.reason === "quota_exceeded";
    if (e.cost_spent_cents >= FREE_COST_FUSE_CENTS) return e.reason === "cost_fuse";
    return e.allowed;
  });

export type Entitlement = Omit<z.infer<typeof entitlement>, "cost_spent_cents" | "plan_id"> & {
  plan_id: string;
};

export async function entitlementCheck(userId: string): Promise<Entitlement> {
  const [{ allowed, reason, plan_id, included_calls, used_billable }] = await confirmedLookup(
    "entitlement",
    () => supabaseAdmin.rpc("entitlement_check", { _user_id: userId }),
    z.tuple([entitlement]),
  );
  return { allowed, reason, plan_id, included_calls, used_billable };
}

// The 402 body a route returns when quota or the cost fuse blocks a call.
export function quotaBlockedBody(e: Entitlement, upgradeUrl: string) {
  // A8: a trial that is used up, with the Free plan's reads used too. Nothing was charged.
  if (e.reason === "trial_used_up") {
    return {
      error: "trial_used_up",
      message: TRIAL_USED_UP_MESSAGE,
      plan: e.plan_id,
      used: e.used_billable,
      included: e.included_calls,
      upgrade_url: upgradeUrl,
    };
  }
  return {
    error: e.reason === "cost_fuse" ? "cost_fuse" : "quota_exceeded",
    message:
      e.reason === "cost_fuse"
        ? "This account has hit its free usage safety limit. Add a plan to continue."
        : `You have used all ${e.included_calls} included calls this month. Upgrade to continue.`,
    plan: e.plan_id,
    used: e.used_billable,
    included: e.included_calls,
    upgrade_url: upgradeUrl,
  };
}
