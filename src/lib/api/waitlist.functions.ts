import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pageRequest } from "./report-page";
import { waitlistStatus } from "./waitlist-report";

// Include the saved finding that prompted the request, without the source
// document or private details. The dashboard preserves the reviewed version
// for the status decision even if the visitor submits another check meanwhile.
export const getWaitlist = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(pageRequest)
  .handler(async ({ context, data }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return { admin: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { waitlistPage } = await import("./waitlist-report");
    const { readReportPage } = await import("./report-page");
    const result = await readReportPage(data.page, waitlistPage, (first, last) =>
      supabaseAdmin
        .from("waitlist")
        .select(
          "id,email,company,status,created_at,source,approved_at,check_id,domain_checks:check_id(id,host,readable,failure_reason,checked_at,method,detail,http_status,checker_version)",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .order("id")
        .range(first, last)
        .retry(false),
    );
    return { admin: true as const, ...result };
  });

export const setWaitlistStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      id: z.uuid(),
      status: waitlistStatus,
      expected: waitlistStatus,
      checkId: z.uuid().nullable(),
      approvedAt: z.iso.datetime({ offset: true }).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId)))
      return { ok: false as const, message: "Only an admin can record a decision." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("admin_waitlist_status", {
      _actor: userId,
      _id: data.id,
      _status: data.status,
      _expected: data.expected,
      _expected_check: data.checkId,
      _expected_approval: data.approvedAt,
    });
    if (result.error?.message === "admin_stale_record")
      return {
        ok: false as const,
        message: "This entry changed. Review the current finding and status before deciding again.",
      };
    if (result.error || result.status !== 200 || typeof result.data !== "boolean")
      throw new Error("Could not confirm this decision.");
    return { ok: true as const, changed: result.data };
  });
