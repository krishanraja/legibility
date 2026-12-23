import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pageRequest } from "./report-page";

// An old browser session can still contain a previous email. Resolve a
// suggestion through Auth and check it again before the visitor sends it.
export const getSaveRecipient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return { id: context.userId, address: context.verifiedEmail ?? null };
  });

// Checks can be saved before sign-in. Match only the address currently
// confirmed by Auth, never a request parameter or an earlier token claim.
export const getMyChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(pageRequest)
  .handler(async ({ context, data }) => {
    const email = context.verifiedEmail;
    if (!email) throw new Error("We could not verify your sign-in address.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readReportPage } = await import("./report-page");
    const { historyPage } = await import("./check-history");

    // A visitor may save an older check after a newer one. Order by the
    // observation instant, with its immutable ID as the tiebreaker.
    return readReportPage(data.page, historyPage, (first, last) =>
      supabaseAdmin
        .from("check_captures")
        .select(
          "check_id,domain_checks(id,host,checked_at,readable,failure_reason,method,detail,http_status,checker_version)",
          { count: "exact" },
        )
        .eq("email", email)
        .order("domain_checks(checked_at)", { ascending: false })
        .order("check_id")
        .range(first, last)
        .retry(false),
    );
  });
