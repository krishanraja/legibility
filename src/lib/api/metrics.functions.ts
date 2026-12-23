import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { measuredRows } from "@/lib/api/internal-accounts";

// Service-only reads. Failure of a supporting signal leaves independently
// confirmed counts visible, with a retry for the failed measurement.
export const getMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return { admin: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { evaluation, methodReport, monthlyReport, readTotals, RESTORED_RUN, EVALUATION_FIELDS } =
      await import("./metric-report");
    const now = new Date();
    const [totals, byMethod, evalRun, kill] = await Promise.all([
      supabaseAdmin.rpc("admin_read_totals", { _actor: userId }, { count: "exact" }),
      supabaseAdmin.rpc("trust_rate_by_method", undefined, { count: "exact" }),
      supabaseAdmin
        .from("golden_eval_runs")
        .select(EVALUATION_FIELDS, {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .retry(false),
      supabaseAdmin.rpc("kill_dashboard", undefined, { count: "exact" }),
    ]);

    const runs = measuredRows(evalRun, 1);
    const latest = evaluation.safeParse(runs?.[0]);
    const noRuns = runs?.length === 0;
    const hasRun = latest.success && Date.parse(latest.data.created_at) <= Date.now();
    return {
      admin: true as const,
      totals: readTotals(measuredRows(totals), now),
      byMethod: methodReport.safeParse(measuredRows(byMethod)).data ?? null,
      latestEval: hasRun ? { ...latest.data, restored: latest.data.id === RESTORED_RUN } : null,
      evalUnavailable: !noRuns && !hasRun,
      kill: monthlyReport.safeParse(measuredRows(kill)).data ?? null,
    };
  });
