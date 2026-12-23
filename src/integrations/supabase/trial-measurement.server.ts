import { supabaseAdmin } from "./client.server";
import { trialMeasurement } from "@/lib/api/trial-report";

// An explicit empty sample permits the configured fallback. Unavailability
// or a partial response cannot authorize provisioning at an assumed cost.
export async function measuredTrialCost() {
  const response = await supabaseAdmin.rpc("trial_cost_per_call").single();
  const sample = trialMeasurement.safeParse(response.data);
  if (response.status !== 200 || response.error || !sample.success) {
    throw new Error("Could not verify the trial cost.");
  }
  return sample.data;
}
